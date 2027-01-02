/** The answer to a pattern, or to a pattern and a value. `limit` means it needed more work than is allowed. */
export type PatternVerdict = 'valid' | 'match' | 'mismatch' | 'invalid' | 'limit';

/** A set of UTF-16 code units, as the first and last of each range in ascending order. */
type CharacterSet = number[];

type Node =
  | { kind: 'set'; set: CharacterSet }
  | { kind: 'assert'; op: number }
  | { kind: 'group'; index: number; body: Node }
  | { kind: 'look'; behind: boolean; negated: boolean; body: Node }
  | { kind: 'reference'; group: number | string }
  | { kind: 'sequence' | 'alternatives'; items: Node[] }
  | { kind: 'repeat'; body: Node; min: number; max: number; greedy: boolean; firstGroup: number; endGroup: number };

const enum Op {
  Match,
  Start,
  End,
  Word,
  NotWord,
  /** set, direction */
  Set,
  /** set, direction, least, most: a greedy repetition of one set */
  Run,
  /** register: the position */
  Save,
  /** register: zero */
  Zero,
  /** group, direction */
  Reference,
  Jump,
  /** target tried after the next instruction */
  Split,
  /** counter, least, most, greedy, exit */
  Loop,
  /** position register, first capture register, end capture register */
  Enter,
  /** counter, position register, least, loop */
  Repeat,
  /** look, negated, exit */
  Look,
  /** look, negated */
  LookEnd,
}

class Invalid extends Error {}
class TooMuchWork extends Error {}

/** The largest repeat count told apart from no limit at all. */
const MAX_COUNT = 0x7fffffff;
const LAST_UNIT = 0xffff;

const unit = (character: string): number => character.charCodeAt(0);
const isDigit = (character: string): boolean => character >= '0' && character <= '9';
const isLetter = (character: string): boolean => (character >= 'A' && character <= 'Z') || (character >= 'a' && character <= 'z');

/** The ranges in ascending order with none overlapping. */
function normalized(ranges: CharacterSet): CharacterSet {
  const pairs: [number, number][] = [];
  for (let i = 0; i < ranges.length; i += 2) pairs.push([ranges[i], ranges[i + 1]]);
  pairs.sort((a, b) => a[0] - b[0]);
  const set: CharacterSet = [];
  for (const [first, last] of pairs)
    if (set.length && first <= set[set.length - 1] + 1) set[set.length - 1] = Math.max(set[set.length - 1], last);
    else set.push(first, last);
  return set;
}

/** Every code unit outside a normalized set. */
function complement(set: CharacterSet): CharacterSet {
  const outside: CharacterSet = [];
  let next = 0;
  for (let i = 0; i < set.length; i += 2) {
    if (set[i] > next) outside.push(next, set[i] - 1);
    next = set[i + 1] + 1;
  }
  if (next <= LAST_UNIT) outside.push(next, LAST_UNIT);
  return outside;
}

function contains(set: CharacterSet, character: number): boolean {
  let low = 0;
  let high = set.length >> 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (character > set[2 * middle + 1]) low = middle + 1;
    else high = middle;
  }
  return 2 * low < set.length && character >= set[2 * low];
}

const DIGIT: CharacterSet = [48, 57];
const WORD: CharacterSet = [48, 57, 65, 90, 95, 95, 97, 122];
// prettier-ignore
const SPACE: CharacterSet = [9, 13, 32, 32, 160, 160, 0x1680, 0x1680, 0x2000, 0x200a, 0x2028, 0x2029, 0x202f, 0x202f, 0x205f, 0x205f, 0x3000, 0x3000, 0xfeff, 0xfeff];
const NOT_LINE_END: CharacterSet = complement([10, 10, 13, 13, 0x2028, 0x2029]);
const CONTROLS: Record<string, number> = { f: 12, n: 10, r: 13, t: 9, v: 11 };

/** Reads a pattern by the ECMAScript grammar without flags, including the legacy forms browsers accept. */
class Parser {
  private at = 0;
  private depth = 0;
  private groups = 0;
  private readonly names = new Map<string, number>();
  private readonly references: { kind: 'reference'; group: number | string }[] = [];
  /** How many groups the whole pattern captures, which decides what `\2` means before the second one. */
  private total = 0;
  private named = false;

  constructor(private readonly source: string) {
    for (let i = 0, inSet = false; i < source.length; i++) {
      const character = source[i];
      if (character === '\\') i++;
      else if (character === '[') inSet = true;
      else if (character === ']') inSet = false;
      else if (character === '(' && !inSet) {
        const named = source.startsWith('?<', i + 1) && source[i + 3] !== '=' && source[i + 3] !== '!';
        if (named || source[i + 1] !== '?') this.total++;
        this.named ||= named;
      }
    }
  }

  parse(): { root: Node; groups: number; anchored: boolean } {
    const root = this.alternatives();
    if (this.at < this.source.length) throw new Invalid();
    for (const reference of this.references)
      if (typeof reference.group === 'string') {
        const group = this.names.get(reference.group);
        if (group === undefined) throw new Invalid();
        reference.group = group;
      }
    return { root, groups: this.groups, anchored: root.kind === 'sequence' };
  }

  private alternatives(): Node {
    if (++this.depth > PatternMatcher.MAX_DEPTH) throw new TooMuchWork();
    const items = [this.sequence()];
    while (this.take('|')) items.push(this.sequence());
    this.depth--;
    return items.length === 1 ? items[0] : { kind: 'alternatives', items };
  }

  private sequence(): Node {
    const items: Node[] = [];
    while (this.at < this.source.length && this.source[this.at] !== '|' && this.source[this.at] !== ')') items.push(this.term());
    return { kind: 'sequence', items };
  }

  private take(text: string): boolean {
    if (!this.source.startsWith(text, this.at)) return false;
    this.at += text.length;
    return true;
  }

  private term(): Node {
    if (this.take('^')) return { kind: 'assert', op: Op.Start };
    if (this.take('$')) return { kind: 'assert', op: Op.End };
    if (this.take('\\b')) return { kind: 'assert', op: Op.Word };
    if (this.take('\\B')) return { kind: 'assert', op: Op.NotWord };
    const firstGroup = this.groups + 1;
    if (this.take('(?<=')) return this.look(true, false);
    if (this.take('(?<!')) return this.look(true, true);
    const body = this.atom();
    const quantifier = this.quantifier();
    return quantifier ? { kind: 'repeat', body, ...quantifier, firstGroup, endGroup: this.groups + 1 } : body;
  }

  /** The rest of a group, up to and past its closing parenthesis. */
  private closed(): Node {
    const body = this.alternatives();
    if (!this.take(')')) throw new Invalid();
    return body;
  }

  private look(behind: boolean, negated: boolean): Node {
    return { kind: 'look', behind, negated, body: this.closed() };
  }

  private atom(): Node {
    if (this.take('(?=')) return this.look(false, false);
    if (this.take('(?!')) return this.look(false, true);
    if (this.take('(?:')) return this.closed();
    if (this.take('(')) {
      const index = ++this.groups;
      if (this.take('?')) {
        const name = this.name();
        if (name === null || this.names.has(name)) throw new Invalid();
        this.names.set(name, index);
      }
      return { kind: 'group', index, body: this.closed() };
    }
    if (this.take('[')) return { kind: 'set', set: this.characterClass() };
    if (this.take('.')) return { kind: 'set', set: NOT_LINE_END };
    if (this.take('\\')) return this.escape();
    if ('*+?'.includes(this.source[this.at]) || this.braces()) throw new Invalid();
    const character = unit(this.source[this.at++]);
    return { kind: 'set', set: [character, character] };
  }

  /** A group's name in angle brackets, or null where there is none. Names use ASCII letters, digits, `$` and `_`. */
  private name(): string | null {
    let end = this.at + 1;
    const isPart = (character: string) => isLetter(character) || character === '$' || character === '_';
    while (isPart(this.source[end]) || (end > this.at + 1 && isDigit(this.source[end]))) end++;
    if (this.source[this.at] !== '<' || end === this.at + 1 || this.source[end] !== '>') return null;
    const name = this.source.slice(this.at + 1, end);
    this.at = end + 1;
    return name;
  }

  /** The counts of a quantifier in braces, which leaves the position where it was. */
  private braces(): { length: number; min: number; max: number } | null {
    if (this.source[this.at] !== '{') return null;
    let i = this.at + 1;
    const count = () => {
      const start = i;
      let value = 0;
      for (; isDigit(this.source[i]); i++) value = Math.min(MAX_COUNT, value * 10 + Number(this.source[i]));
      return i === start ? null : value;
    };
    const min = count();
    if (min === null) return null;
    let max: number = min;
    if (this.source[i] === ',') {
      i++;
      max = count() ?? MAX_COUNT;
    }
    return this.source[i] === '}' ? { length: i + 1 - this.at, min, max } : null;
  }

  private quantifier(): { min: number; max: number; greedy: boolean } | null {
    let counts: { min: number; max: number };
    if (this.take('*')) counts = { min: 0, max: MAX_COUNT };
    else if (this.take('+')) counts = { min: 1, max: MAX_COUNT };
    else if (this.take('?')) counts = { min: 0, max: 1 };
    else {
      const braces = this.braces();
      if (!braces) return null;
      if (braces.min > braces.max) throw new Invalid();
      this.at += braces.length;
      counts = braces;
    }
    return { min: counts.min, max: counts.max, greedy: !this.take('?') };
  }

  /** What follows a backslash outside a character class. */
  private escape(): Node {
    const character = this.source[this.at];
    if (character === undefined) throw new Invalid();
    if (character >= '1' && character <= '9') {
      let end = this.at;
      let group = 0;
      for (; isDigit(this.source[end]); end++) group = Math.min(MAX_COUNT, group * 10 + Number(this.source[end]));
      if (group <= this.total) {
        this.at = end;
        return { kind: 'reference', group };
      }
    }
    if (character === 'k' && this.named) {
      this.at++;
      const name = this.name();
      if (name === null) throw new Invalid();
      const reference = { kind: 'reference' as const, group: name };
      this.references.push(reference);
      return reference;
    }
    return { kind: 'set', set: this.escapedSet(false) };
  }

  /** The set an escape stands for, read from the character after the backslash. */
  private escapedSet(inClass: boolean): CharacterSet {
    const character = this.source[this.at++];
    // Only Unicode mode reads an escape such as \p{L}. Without it the escape would match its own letters and braces.
    const unicode = this.source[this.at] === '{' && 'pPu'.includes(character);
    if (character === undefined || unicode || (character === 'k' && this.named)) throw new Invalid();
    switch (character) {
      case 'd':
        return DIGIT;
      case 'D':
        return complement(DIGIT);
      case 'w':
        return WORD;
      case 'W':
        return complement(WORD);
      case 's':
        return SPACE;
      case 'S':
        return complement(SPACE);
    }
    const value = this.escapedUnit(character, inClass);
    return [value, value];
  }

  private escapedUnit(character: string, inClass: boolean): number {
    if (character in CONTROLS) return CONTROLS[character];
    if (character === 'b') return 8;
    if (character === 'c') {
      const next = this.source[this.at];
      if (isLetter(next) || (inClass && (isDigit(next) || next === '_'))) return unit(this.source[this.at++]) % 32;
      // The backslash stands for itself, and the letter after it is read next.
      this.at--;
      return 92;
    }
    if (character === 'x' || character === 'u') {
      const end = this.at + (character === 'x' ? 2 : 4);
      let value = 0;
      for (let i = this.at; i < end; i++) {
        const digit = '0123456789abcdef'.indexOf(this.source[i]?.toLowerCase() ?? '?');
        // An escape without its digits stands for the letter alone.
        if (digit < 0) return unit(character);
        value = value * 16 + digit;
      }
      this.at = end;
      return value;
    }
    if (character >= '0' && character <= '7') {
      let value = Number(character);
      for (let i = 0; i < 2 && this.source[this.at] >= '0' && this.source[this.at] <= '7' && value * 8 <= 0xff; i++)
        value = value * 8 + Number(this.source[this.at++]);
      return value;
    }
    return unit(character);
  }

  private characterClass(): CharacterSet {
    const negated = this.take('^');
    const ranges: CharacterSet = [];
    while (!this.take(']')) {
      const first = this.classAtom();
      if (this.source[this.at] !== '-' || this.source[this.at + 1] === ']') {
        ranges.push(...first);
        continue;
      }
      this.at++;
      const last = this.classAtom();
      const single = (set: CharacterSet) => set.length === 2 && set[0] === set[1];
      // A hyphen beside a set such as \d stands for itself.
      if (!single(first) || !single(last)) ranges.push(...first, 45, 45, ...last);
      else if (first[0] > last[0]) throw new Invalid();
      else ranges.push(first[0], last[0]);
    }
    const set = normalized(ranges);
    return negated ? complement(set) : set;
  }

  private classAtom(): CharacterSet {
    if (this.at >= this.source.length) throw new Invalid();
    if (this.take('\\')) return this.escapedSet(true);
    const character = unit(this.source[this.at++]);
    return [character, character];
  }
}

/** A pattern's instructions, with the sets they name and the registers they write. */
class Program {
  readonly code: number[] = [];
  readonly sets: CharacterSet[] = [];
  /** Captures come first, a start and an end each, then the counter and the start of every loop. */
  registers: number;
  looks = 0;

  constructor(
    root: Node,
    readonly groups: number,
    readonly anchored: boolean,
  ) {
    this.registers = 2 * groups + 2;
    this.emit(root, 1);
    this.code.push(Op.Match);
  }

  private setIndex(set: CharacterSet): number {
    this.sets.push(set);
    return this.sets.length - 1;
  }

  /** Append the instructions of a node that reads forwards, or backwards inside a lookbehind. */
  private emit(node: Node, direction: 1 | -1): void {
    const code = this.code;
    switch (node.kind) {
      case 'set':
        code.push(Op.Set, this.setIndex(node.set), direction);
        return;
      case 'assert':
        code.push(node.op);
        return;
      case 'reference':
        code.push(Op.Reference, node.group as number, direction);
        return;
      case 'group': {
        const register = 2 * node.index;
        code.push(Op.Save, direction > 0 ? register : register + 1);
        this.emit(node.body, direction);
        code.push(Op.Save, direction > 0 ? register + 1 : register);
        return;
      }
      case 'sequence':
        for (const item of direction > 0 ? node.items : [...node.items].reverse()) this.emit(item, direction);
        return;
      case 'alternatives': {
        const jumps: number[] = [];
        node.items.forEach((item, i) => {
          const last = i === node.items.length - 1;
          const split = code.length;
          if (!last) code.push(Op.Split, 0);
          this.emit(item, direction);
          if (last) return;
          jumps.push(code.length + 1);
          code.push(Op.Jump, 0);
          code[split + 1] = code.length;
        });
        for (const jump of jumps) code[jump] = code.length;
        return;
      }
      case 'look': {
        const look = this.looks++;
        const start = code.length;
        code.push(Op.Look, look, node.negated ? 1 : 0, 0);
        this.emit(node.body, node.behind ? -1 : 1);
        code.push(Op.LookEnd, look, node.negated ? 1 : 0);
        code[start + 3] = code.length;
        return;
      }
      case 'repeat': {
        const { body, min, max, greedy } = node;
        if (body.kind === 'set' && greedy) {
          code.push(Op.Run, this.setIndex(body.set), direction, min, max);
          return;
        }
        const counter = this.registers++;
        const start = this.registers++;
        code.push(Op.Zero, counter);
        const loop = code.length;
        code.push(Op.Loop, counter, min, max, greedy ? 1 : 0, 0);
        code.push(Op.Enter, start, 2 * node.firstGroup, 2 * node.endGroup);
        this.emit(body, direction);
        code.push(Op.Repeat, counter, start, min, loop);
        code[loop + 5] = code.length;
      }
    }
  }
}

/**
 * Answers a field's pattern as ECMAScript does, in a counted number of steps.
 *
 * A pattern is wrapped as `^(?:pattern)$` and read without flags. The Java validator runs this same matcher,
 * instruction for instruction, so both libraries give one answer to every pattern on every machine,
 * including the answer that a pattern takes too much work. The browser's own engine gives no such count.
 *
 * It departs from a browser in three ways. A group's name uses ASCII letters, digits, `$` and `_` alone, and is used once.
 * The inline flags of recent browsers, such as `(?i:a)`, are not read. The escapes of Unicode mode, `\p{`, `\P{` and
 * `\u{`, are invalid, where a browser without that mode reads them as their own characters.
 */
export class PatternMatcher {
  /** The steps one answer may take. Reading a run of characters counts one step for every 16 of them. */
  static readonly MAX_STEPS = 1_000_000;
  static readonly MAX_PATTERN = 10_000;
  static readonly MAX_DEPTH = 250;

  private steps = 0;
  /** Unset registers hold -1. An attempt that fails puts back every value it changed. */
  private readonly registers: number[];
  /**
   * What to go back to, three numbers each. A choice is an instruction, the position to resume it from, and
   * the last position to resume it from. A register's earlier value is the complement of its number, then the value.
   */
  private readonly stack: number[] = [];
  /** The height of the stack and the position where each assertion began. */
  private readonly heights: number[] = [];
  private readonly positions: number[] = [];

  private constructor(
    private readonly program: Program,
    private readonly text: string,
  ) {
    this.registers = new Array(program.registers).fill(-1);
  }

  /** The verdict on a value, or on the pattern alone where the value is null. */
  static verdict(pattern: string, value: string | null = null): PatternVerdict {
    return this.run(pattern, value).verdict;
  }

  /** The verdict with the steps it took, which the shared cases hold both libraries to. */
  static run(pattern: string, value: string | null): { verdict: PatternVerdict; steps: number } {
    if (pattern.length > this.MAX_PATTERN) return { verdict: 'limit', steps: 0 };
    let matcher: PatternMatcher | null = null;
    try {
      const { root, groups, anchored } = new Parser('^(?:' + pattern + ')$').parse();
      if (value === null) return { verdict: 'valid', steps: 0 };
      matcher = new PatternMatcher(new Program(root, groups, anchored), value);
      const verdict = matcher.matches() ? 'match' : 'mismatch';
      return { verdict, steps: matcher.steps };
    } catch (error) {
      if (error instanceof Invalid) return { verdict: 'invalid', steps: 0 };
      if (error instanceof TooMuchWork) return { verdict: 'limit', steps: matcher?.steps ?? 0 };
      throw error;
    }
  }

  private matches(): boolean {
    // A pattern such as `a)|(?:b` closes the wrapping group itself, and can then match from any position.
    const last = this.program.anchored ? 0 : this.text.length;
    for (let start = 0; start <= last; start++) if (this.matchesFrom(start)) return true;
    return false;
  }

  private spend(steps: number): void {
    this.steps += steps;
    if (this.steps > PatternMatcher.MAX_STEPS) throw new TooMuchWork();
  }

  private isWord(position: number): boolean {
    return position >= 0 && position < this.text.length && contains(WORD, this.text.charCodeAt(position));
  }

  private matchesFrom(origin: number): boolean {
    const { heights, positions, registers, stack, text } = this;
    const { code, sets } = this.program;
    let pc = 0;
    let position = origin;
    for (;;) {
      this.spend(1);
      let failed = false;
      switch (code[pc] as Op) {
        case Op.Match:
          return true;
        case Op.Start:
          failed = position !== 0;
          pc++;
          break;
        case Op.End:
          failed = position !== text.length;
          pc++;
          break;
        case Op.Word:
        case Op.NotWord:
          failed = (this.isWord(position - 1) !== this.isWord(position)) !== (code[pc] === Op.Word);
          pc++;
          break;
        case Op.Set: {
          const direction = code[pc + 2];
          const index = direction > 0 ? position : position - 1;
          failed = index < 0 || index >= text.length || !contains(sets[code[pc + 1]], text.charCodeAt(index));
          position += direction;
          pc += 3;
          break;
        }
        case Op.Run: {
          const set = sets[code[pc + 1]];
          const direction = code[pc + 2];
          const min = code[pc + 3];
          const available = direction > 0 ? text.length - position : position;
          const most = Math.min(code[pc + 4], available);
          const first = direction > 0 ? position : position - 1;
          let count = 0;
          while (count < most && contains(set, text.charCodeAt(first + direction * count))) count++;
          this.spend(count >> 4);
          failed = count < min;
          pc += 5;
          if (count > min) stack.push(pc, position + direction * (count - 1), position + direction * min);
          position += direction * count;
          break;
        }
        case Op.Save:
          this.write(code[pc + 1], position);
          pc += 2;
          break;
        case Op.Zero:
          this.write(code[pc + 1], 0);
          pc += 2;
          break;
        case Op.Reference: {
          const start = registers[2 * code[pc + 1]];
          const end = registers[2 * code[pc + 1] + 1];
          const direction = code[pc + 2];
          // A group that has not matched stands for no text.
          const length = start < 0 || end < 0 ? 0 : end - start;
          const from = direction > 0 ? position : position - length;
          this.spend(length >> 4);
          failed = from < 0 || from + length > text.length;
          for (let i = 0; i < length && !failed; i++) failed = text.charCodeAt(from + i) !== text.charCodeAt(start + i);
          position += direction * length;
          pc += 3;
          break;
        }
        case Op.Jump:
          pc = code[pc + 1];
          break;
        case Op.Split:
          stack.push(code[pc + 1], position, position);
          pc += 2;
          break;
        case Op.Loop: {
          const count = registers[code[pc + 1]];
          const exit = code[pc + 5];
          const body = pc + 6;
          if (count < code[pc + 2]) pc = body;
          else if (count >= code[pc + 3]) pc = exit;
          else {
            const greedy = code[pc + 4] === 1;
            stack.push(greedy ? exit : body, position, position);
            pc = greedy ? body : exit;
          }
          break;
        }
        case Op.Enter: {
          this.write(code[pc + 1], position);
          const end = code[pc + 3];
          this.spend((end - code[pc + 2]) >> 4);
          for (let register = code[pc + 2]; register < end; register++) if (registers[register] !== -1) this.write(register, -1);
          pc += 4;
          break;
        }
        case Op.Repeat: {
          const count = registers[code[pc + 1]];
          // Past the least count, a turn that read nothing ends the loop rather than repeating for ever.
          failed = count >= code[pc + 3] && position === registers[code[pc + 2]];
          if (!failed) this.write(code[pc + 1], count + 1);
          pc = code[pc + 4];
          break;
        }
        case Op.Look:
          heights[code[pc + 1]] = stack.length;
          positions[code[pc + 1]] = position;
          if (code[pc + 2] === 1) stack.push(code[pc + 3], position, position);
          pc += 4;
          break;
        case Op.LookEnd: {
          const height = heights[code[pc + 1]];
          if (code[pc + 2] === 1) {
            while (stack.length > height) this.undo();
            failed = true;
            break;
          }
          // An assertion that holds is not searched again, but what it captured can still be undone.
          let kept = height;
          for (let i = height; i < stack.length; i += 3)
            if (stack[i] < 0) {
              stack[kept] = stack[i];
              stack[kept + 1] = stack[i + 1];
              stack[kept + 2] = 0;
              kept += 3;
            }
          stack.length = kept;
          position = positions[code[pc + 1]];
          pc += 3;
          break;
        }
      }
      if (!failed) continue;
      for (;;) {
        if (!stack.length) return false;
        const top = stack.length - 3;
        if (stack[top] < 0) {
          this.undo();
          continue;
        }
        pc = stack[top];
        position = stack[top + 1];
        const last = stack[top + 2];
        if (position === last) stack.length = top;
        else stack[top + 1] = position + (last > position ? 1 : -1);
        break;
      }
    }
  }

  private write(register: number, value: number): void {
    this.stack.push(~register, this.registers[register], 0);
    this.registers[register] = value;
  }

  /** Take the last entry off the stack, putting back the register value it holds, if it holds one. */
  private undo(): void {
    const { registers, stack } = this;
    const top = stack.length - 3;
    if (stack[top] < 0) registers[~stack[top]] = stack[top + 1];
    stack.length = top;
  }
}
