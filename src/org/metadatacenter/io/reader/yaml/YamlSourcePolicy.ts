import { CST, isAlias, isMap, isScalar, isSeq, Lexer, parseAllDocuments, Scalar } from 'yaml';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { ExactDecimal } from '../../../policy/NumericPolicy';

/** A number or boolean in a YAML mapping: the value, the text it was read from, and whether YAML typed it as an integer. */
interface Spelling {
  value: unknown;
  text: string;
  integer: boolean;
}

/** The source text of each number and boolean a parsed mapping holds, with the value read from it. */
const spellings = new WeakMap<object, Map<string, Spelling>>();

const INT_TAG = 'tag:yaml.org,2002:int';
const INTEGER = /^(?:[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+)$/;

/** The record of the value at `key`, while the mapping still holds the value read from its text. */
function spellingOf(mapping: JsonNode, key: string): Spelling | null {
  const spelling = spellings.get(mapping)?.get(key);
  return spelling !== undefined && Object.is(spelling.value, mapping[key]) ? spelling : null;
}

/**
 * The text a number or boolean in a parsed YAML mapping was written as, for a position that holds a
 * literal rather than a number, while the mapping still holds the value read from that text.
 */
export function yamlSpelling(mapping: JsonNode, key: string): string | null {
  return spellingOf(mapping, key)?.text ?? null;
}

/**
 * How the number or boolean at `key` in a parsed YAML mapping was written, or null where the mapping
 * holds no value read from YAML text there. `integer` says whether YAML typed it as an integer. YAML
 * 1.2's core schema types `3`, `-3`, `0o17` and `0x1F` as integers, and `3.0`, `3e0` and `!!float 3`
 * as floats, whatever value each denotes. Java's reader holds an integer only where YAML typed one.
 */
export function yamlNumberSpelling(mapping: JsonNode, key: string): { text: string; integer: boolean } | null {
  const spelling = spellingOf(mapping, key);
  return spelling === null ? null : { text: spelling.text, integer: spelling.integer };
}

/** Give `to`, a copy of the parsed mapping `from`, the source text of each number and boolean `from` holds. */
export function carryYamlSpellings(from: object, to: object): void {
  const recorded = spellings.get(from);
  if (recorded !== undefined) spellings.set(to, recorded);
}

/** The code points SnakeYAML reads of one document before it refuses it, its default `codePointLimit`. */
const CODE_POINT_LIMIT = 3 * 1024 * 1024;
/** The depth of node SnakeYAML composes before it refuses a document, its default `nestingDepthLimit`. */
export const YAML_NESTING_LIMIT = 50;
const NESTING_LIMIT = YAML_NESTING_LIMIT;
/** The aliases to a mapping or a list SnakeYAML takes in one document, its default `maxAliasesForCollections`. */
const COLLECTION_ALIAS_LIMIT = 50;
/** The longest plain scalar SnakeYAML resolves to a number, boolean or null. A longer one is text. */
const PLAIN_RESOLUTION_LIMIT = 1024;
/** The nodes Java's `ArtifactSourceParser` reads, an alias's target counted at each use. */
const EXPANSION_LIMIT = 1_000_000;
/**
 * The UTF-16 code units of key and scalar text a document's expansion may read, an alias's target
 * counted at each use. A document within the code point limit holds at most twice that many in its own
 * text, so only aliases take a document past it. Counting nodes alone lets one scalar of megabytes,
 * aliased a few hundred times, read in milliseconds and then write as half a gigabyte.
 */
const EXPANDED_TEXT_LIMIT = 2 * CODE_POINT_LIMIT;

/**
 * Offset where SnakeYAML starts counting code points after leading directive, comment and blank
 * lines preceding a document start marker (`---`). Scans line-by-line in O(n) time so pathological
 * inputs with many `%`, `#` or blank lines cannot trigger regex backtracking.
 */
function documentStartOffset(source: string): number {
  let i = 0;
  let sawDirective = false;
  const len = source.length;
  while (i < len) {
    const lineStart = i;
    if (source.charCodeAt(i) === 0x25 /* % */) {
      sawDirective = true;
      while (i < len && source.charCodeAt(i) !== 0x0a && source.charCodeAt(i) !== 0x0d) i++;
      if (i >= len) return 0;
      i += source.charCodeAt(i) === 0x0d && source.charCodeAt(i + 1) === 0x0a ? 2 : 1;
      continue;
    }
    let j = i;
    while (j < len && (source.charCodeAt(j) === 0x20 || source.charCodeAt(j) === 0x09)) j++;
    if (j < len && source.charCodeAt(j) === 0x23 /* # */) {
      while (j < len && source.charCodeAt(j) !== 0x0a && source.charCodeAt(j) !== 0x0d) j++;
      if (j >= len) return 0;
      i = j + (source.charCodeAt(j) === 0x0d && source.charCodeAt(j + 1) === 0x0a ? 2 : 1);
      continue;
    }
    if (j < len && (source.charCodeAt(j) === 0x0a || source.charCodeAt(j) === 0x0d)) {
      i = j + (source.charCodeAt(j) === 0x0d && source.charCodeAt(j + 1) === 0x0a ? 2 : 1);
      continue;
    }
    if (source.startsWith('---', lineStart)) {
      const after = lineStart + 3;
      if (
        after === len ||
        source.charCodeAt(after) === 0x20 ||
        source.charCodeAt(after) === 0x09 ||
        source.charCodeAt(after) === 0x0a ||
        source.charCodeAt(after) === 0x0d
      ) {
        return sawDirective ? lineStart : after;
      }
    }
    return 0;
  }
  return 0;
}

/**
 * The code points of `source` that SnakeYAML counts against its limit. It does not count a final line
 * break, and it starts counting again at a document start marker: after the marker, or at the marker
 * where directives precede it. Measured against SnakeYAML 2.7, as Java's reader uses it.
 */
function countedCodePoints(source: string): number {
  let end = source.length;
  if (source.endsWith('\r\n')) end -= 2;
  else if (source.endsWith('\n') || source.endsWith('\r')) end -= 1;
  const start = documentStartOffset(source);
  let count = 0;
  for (let i = start; i < end; i++) {
    const unit = source.charCodeAt(i);
    // A surrogate pair is one code point.
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < end) {
      const next = source.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
    }
    count++;
  }
  return count;
}

/**
 * Refuse a document nested deeper than a reader composes, before the `yaml` package composes it.
 * SnakeYAML stops at the limit as it reads. The `yaml` package composes the whole document first,
 * which takes seconds for a deeply nested one of the size the code point limit admits. Its lexer reads
 * each quoted scalar, plain scalar, comment and block scalar as one token. A `[` or `{` token therefore
 * opens a flow collection, and a `-` or `?` token that does not follow a scalar marker opens a block
 * collection. The flow collections open at once, and the block collections opened on one line, count
 * at most one more than the depth of the node they reach, one more only where the root is itself such
 * a collection. A count more than one past the limit therefore reaches a node the composed check
 * refuses, so this refuses nothing that would have been read.
 */
function assertShallowSource(source: string): void {
  let flow = 0;
  let run = 0;
  let previous = '';
  for (const token of new Lexer().lex(source)) {
    if (token === '[' || token === '{') {
      if (++flow > NESTING_LIMIT + 1) throw new SyntaxError('YAML nesting limit');
    } else if (token === ']' || token === '}') {
      flow = Math.max(0, flow - 1);
    }
    if ((token === '-' || token === '?') && previous !== CST.SCALAR) {
      if (++run > NESTING_LIMIT + 1) throw new SyntaxError('YAML nesting limit');
    } else if (!/^[ \t]*$/.test(token)) {
      // A line break or any content ends the run. The spaces between indicators do not.
      run = 0;
    }
    previous = token;
  }
}

/**
 * Each alias's target, found once in document order: the latest node before the alias that holds its
 * anchor. Also holds the document to SnakeYAML's composition limits, which see the document as written:
 * the depth of each node, an alias counting as a node where it stands and adding no depth for its
 * target, and the number of aliases to a mapping or a list.
 */
function resolveAliases(root: unknown): Map<object, unknown> {
  const anchors = new Map<string, unknown>();
  const targets = new Map<object, unknown>();
  let collectionAliases = 0;
  function walk(node: unknown, depth: number): void {
    if (node === null || typeof node !== 'object') return;
    if (depth > NESTING_LIMIT) throw new SyntaxError('YAML nesting limit');
    if (isAlias(node)) {
      if (!anchors.has(node.source)) throw new SyntaxError('YAML alias to no anchor');
      const target = anchors.get(node.source);
      targets.set(node, target);
      if ((isMap(target) || isSeq(target)) && ++collectionAliases > COLLECTION_ALIAS_LIMIT)
        throw new SyntaxError('YAML aliases to collections exceed the limit');
      return;
    }
    // An anchor names its node from the anchor on, so an alias inside the node refers to it.
    if ((isMap(node) || isSeq(node) || isScalar(node)) && node.anchor) anchors.set(node.anchor, node);
    if (isMap(node)) {
      for (const pair of node.items) {
        walk(pair.key, depth + 1);
        walk(pair.value, depth + 1);
      }
    } else if (isSeq(node)) node.items.forEach((item) => walk(item, depth + 1));
  }
  walk(root, 0);
  return targets;
}

/** The line of `source`, counted from 1, that holds the character at `offset`. */
function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

/**
 * YAML 1.2 core values with exact numbers, literal mapping keys and bounded, acyclic alias expansion. The
 * limits are Java's: SnakeYAML's on the code points of a document, the depth of its nodes and its aliases
 * to collections, and `ArtifactSourceParser`'s on the nodes an alias expansion reads. A YAML number has no
 * length limit in either library, but a plain scalar longer than SnakeYAML resolves is text in both.
 */
export class YamlSourcePolicy {
  public static parse(source: string): JsonNode {
    if (countedCodePoints(source) > CODE_POINT_LIMIT) throw new SyntaxError('The YAML document exceeds the code point limit');
    assertShallowSource(source);
    const documents = parseAllDocuments(source, { version: '1.2', schema: 'core', uniqueKeys: false });
    if (documents.length !== 1) throw new SyntaxError('Expected one YAML document');
    const document = documents[0];
    const [invalid] = [...document.errors, ...document.warnings];
    if (invalid) throw new SyntaxError(`Invalid or unsupported YAML syntax on line ${lineAt(source, invalid.pos[0])}`);
    const targets = resolveAliases(document.contents);
    const active = new Set<object>();
    let remaining = EXPANSION_LIMIT;
    let text = EXPANDED_TEXT_LIMIT;
    /** Count `read` code units of text against the expansion's allowance. */
    function spend(read: string): void {
      text -= read.length;
      if (text < 0) throw new SyntaxError('The YAML document expands past the code point limit');
    }
    const refusal = (message: string, node: unknown) => {
      const offset = (node as { range?: readonly number[] | null }).range?.[0];
      return new SyntaxError(offset === undefined ? message : `${message} on line ${lineAt(source, offset)}`);
    };
    const allowed = new Set(['str', 'bool', 'null', 'int', 'float', 'seq', 'map'].map((t) => 'tag:yaml.org,2002:' + t));
    function read(node: unknown): unknown {
      if (node === null) return null;
      if (!node || typeof node !== 'object') throw new SyntaxError('Unsupported YAML value');
      // An alias stands for its target and is not itself a node Java reads.
      if (isAlias(node)) return read(targets.get(node) ?? null);
      if (--remaining < 0 || active.has(node)) throw refusal('YAML alias expansion limit or cycle', node);
      active.add(node);
      try {
        const tag = 'tag' in node ? (node.tag as string | undefined) : undefined;
        if (tag && !allowed.has(tag)) throw refusal(`Unsupported YAML tag ${tag}`, node);
        if (isMap(node) && (!tag || tag.endsWith(':map'))) {
          const result: Record<string, unknown> = {};
          const keys: string[] = [];
          for (const pair of node.items) {
            if (!isScalar(pair.key)) throw refusal('Artifact mapping keys must be scalar strings', pair.key ?? node);
            if (pair.key.tag && !allowed.has(pair.key.tag)) throw refusal(`Unsupported YAML key tag ${pair.key.tag}`, pair.key);
            const key = pair.key.source ?? String(pair.key.value ?? '');
            spend(key);
            if (Object.hasOwn(result, key)) throw refusal(`Duplicate mapping key "${key}"`, pair.key);
            const value = read(pair.value);
            Object.defineProperty(result, key, { value, enumerable: true, writable: true, configurable: true });
            keys.push(key);
            const scalar = isAlias(pair.value) ? targets.get(pair.value) : pair.value;
            if ((typeof value === 'number' || typeof value === 'boolean' || ExactDecimal.isExact(value)) && isScalar(scalar)) {
              const text = scalar.source ?? String(value);
              const integer = typeof value !== 'boolean' && (scalar.tag ? scalar.tag === INT_TAG : INTEGER.test(text));
              const recorded = spellings.get(result) ?? new Map<string, Spelling>();
              spellings.set(result, recorded.set(key, { value, text, integer }));
            }
          }
          // An object lists an array-index key first, so only a record keeps the order the YAML wrote.
          JsonSourcePolicy.recordStatedKeyOrder(result as JsonNode, keys);
          return result;
        }
        if (isSeq(node) && (!tag || tag.endsWith(':seq'))) return node.items.map((n) => read(n));
        if (isScalar(node)) {
          const text = node.source ?? '';
          spend(text);
          if (tag?.endsWith(':str') || (!tag && node.type !== Scalar.PLAIN)) return text;
          // SnakeYAML resolves a plain scalar by its spelling only up to this length, and reads a longer one as text.
          if (!tag && text.length > PLAIN_RESOLUTION_LIMIT) return text;
          const scalar = tag?.slice('tag:yaml.org,2002:'.length);
          if ((!scalar || scalar === 'null') && /^(?:~|null|Null|NULL|)$/.test(text)) return null;
          if ((!scalar || scalar === 'bool') && /^(?:true|True|TRUE|false|False|FALSE)$/.test(text)) return text.toLowerCase() === 'true';
          if ((!scalar || scalar === 'int') && /^(?:0o[0-7]+|0x[0-9a-fA-F]+)$/.test(text))
            return JsonSourcePolicy.sourceNumber(BigInt(text).toString());
          if ((!scalar || scalar === 'int') && /^[-+]?[0-9]+$/.test(text)) return JsonSourcePolicy.sourceNumber(text);
          if ((!scalar || scalar === 'float') && /^[-+]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][-+]?[0-9]+)?$/.test(text))
            return JsonSourcePolicy.sourceNumber(text);
          if (scalar || /^[-+]?\.(?:inf|Inf|INF|nan|NaN|NAN)$/.test(text))
            throw refusal(`Invalid YAML ${scalar ?? 'number'} ${text}`, node);
          return text;
        }
        throw new SyntaxError('Unsupported YAML value');
      } finally {
        active.delete(node);
      }
    }
    const result = read(document.contents);
    if (!isMap(document.contents)) throw new SyntaxError('Expected a YAML mapping');
    return result as JsonNode;
  }
}
