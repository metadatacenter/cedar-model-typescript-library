/** What a pattern costs: the ways a match can proceed through it, and the length it expands to. */
interface Cost {
  paths: number;
  size: number;
}

/** Signals a pattern whose cost is not known to be small. */
class Undetermined extends Error {}

/**
 * Answers a field pattern on the calling thread, where the answer is certain to come quickly.
 *
 * `RegexPolicy` evaluates a pattern in a worker because backtracking can run away, so its answer comes
 * later. A reader has to decide at once. This counts the ways a match can proceed before running
 * anything, and evaluates only a pattern whose whole search fits `LIMIT`. For any other pattern it gives
 * no answer, and the worker's stands.
 */
export class BoundedRegex {
  private static readonly LIMIT = 1_000_000;
  private static readonly MAX_PATTERN = 1000;
  /** The text length a pattern is costed for at least, so that nested repetition is never cheap. */
  private static readonly MIN_TEXT = 8;

  private at = 0;

  private constructor(
    private readonly pattern: string,
    private readonly textLength: number,
  ) {}

  /** The verdict of `RegexPolicy` on the same pattern and value, or null where it is not certain to be quick. */
  static verdict(pattern: string, value: string | null = null): 'valid' | 'match' | 'mismatch' | 'invalid' | null {
    if (pattern.length > this.MAX_PATTERN) return null;
    const source = '^(?:' + pattern + ')$';
    const textLength = Math.max(value?.length ?? 0, this.MIN_TEXT);
    try {
      const scan = new BoundedRegex(source, textLength);
      const { paths, size } = scan.alternatives();
      if (scan.at < source.length) return 'invalid';
      if (paths * (size + textLength) > this.LIMIT) return null;
      const expression = new RegExp(source);
      if (value === null) return 'valid';
      return expression.test(value) ? 'match' : 'mismatch';
    } catch (error) {
      if (error instanceof Undetermined) return null;
      if (error instanceof SyntaxError) return 'invalid';
      throw error;
    }
  }

  private checked(cost: Cost): Cost {
    if (cost.paths > BoundedRegex.LIMIT || cost.size > BoundedRegex.LIMIT) throw new Undetermined();
    return cost;
  }

  private alternatives(): Cost {
    let { paths, size } = this.sequence();
    while (this.pattern[this.at] === '|') {
      this.at++;
      const next = this.sequence();
      paths += next.paths;
      size += next.size;
    }
    return this.checked({ paths, size });
  }

  private sequence(): Cost {
    let paths = 1;
    let size = 1;
    while (this.at < this.pattern.length && this.pattern[this.at] !== '|' && this.pattern[this.at] !== ')') {
      const next = this.repeated(this.atom());
      paths *= next.paths;
      size += next.size;
      this.checked({ paths, size });
    }
    return { paths, size };
  }

  private atom(): Cost {
    const character = this.pattern[this.at++];
    if (character === '(') return this.group();
    if (character === '[') this.skipClass();
    else if (character === '\\') {
      const escaped = this.pattern[this.at++];
      if (escaped === undefined) throw new SyntaxError('A pattern cannot end with a backslash.');
      // A back reference matches text whose length the pattern does not state.
      if (/[1-9k]/.test(escaped)) throw new Undetermined();
    } else if (/[*+?]/.test(character)) throw new SyntaxError('Nothing to repeat.');
    else if (character === '{' && /^\{\d+(?:,\d*)?\}/.test(this.pattern.slice(this.at - 1))) throw new SyntaxError('Nothing to repeat.');
    return { paths: 1, size: 1 };
  }

  private group(): Cost {
    if (this.pattern[this.at] === '?') {
      // An assertion is searched as a group is, and never searched again once it holds, so a group's cost covers it.
      const opening = /^\?(?::|<?[=!]|<[A-Za-z_$][\w$]*>)/.exec(this.pattern.slice(this.at));
      if (!opening) throw new Undetermined();
      this.at += opening[0].length;
    }
    const inner = this.alternatives();
    if (this.pattern[this.at++] !== ')') throw new SyntaxError('Unterminated group.');
    return inner;
  }

  private skipClass(): void {
    while (this.at < this.pattern.length) {
      const character = this.pattern[this.at++];
      if (character === ']') return;
      if (character === '\\') this.at++;
    }
    throw new SyntaxError('Unterminated character class.');
  }

  /** The cost of an atom under the quantifier that follows it, if one does. */
  private repeated(inner: Cost): Cost {
    const quantifier = /^(?:([*+?])|\{(\d+)(?:(,)(\d*))?\})\??/.exec(this.pattern.slice(this.at));
    if (!quantifier) return inner;
    this.at += quantifier[0].length;
    const [, sign, least, comma, most] = quantifier;
    const min = sign ? (sign === '+' ? 1 : 0) : Number(least);
    const max = sign ? (sign === '?' ? 1 : Infinity) : !comma ? min : most === '' ? Infinity : Number(most);
    if (max < min) throw new SyntaxError('Numbers out of order in quantifier.');
    // Every repetition past the least one consumes text, so an open quantifier repeats at most as often as the text is long.
    const repetitions = max === Infinity ? min + this.textLength : max;
    return this.checked({
      paths: (repetitions - min + 1) * Math.pow(inner.paths, repetitions),
      size: inner.size * Math.max(1, min, max === Infinity ? 1 : max),
    });
  }
}
