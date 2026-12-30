import { ExactDecimal } from '../../../policy/NumericPolicy';
import { javaPlainDecimal } from './JavaPlainDecimal';
import YAML, { isPair, isScalar, isSeq, Scalar, ToStringOptions, visit } from 'yaml';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { mayWriteYamlValuePlain, yamlKeyNeedsQuoting } from './YamlPlainScalarPolicy';
import { YAML_NESTING_LIMIT } from '../../reader/yaml/YamlSourcePolicy';

const options = {
  blockQuote: 'literal',
  doubleQuotedMinMultiLineLength: 1000000000,
  lineWidth: 0,
  minContentWidth: 0,
  defaultStringType: 'QUOTE_DOUBLE',
  defaultKeyType: 'PLAIN',
  doubleQuotedAsJSON: true,
} as ToStringOptions;

// Match the Java library's SnakeYAML double-quoted spelling. JSON-style quoting alone leaves
// C1 controls literal; Java rejects those, and folds a literal NEL into a different character.
const shortEscapes = new Map<number, string>([
  [0, '0'],
  [7, 'a'],
  [8, 'b'],
  [9, 't'],
  [10, 'n'],
  [11, 'v'],
  [12, 'f'],
  [13, 'r'],
  [27, 'e'],
  [34, '"'],
  [92, '\\'],
  [0x85, 'N'],
  [0xa0, '_'],
  [0x2028, 'L'],
  [0x2029, 'P'],
]);

function quoteLikeJava(value: string): string {
  let result = '"';
  for (const character of value) {
    const code = character.codePointAt(0)!;
    const short = shortEscapes.get(code);
    if (short !== undefined) result += '\\' + short;
    else if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) result += '\\x' + code.toString(16).padStart(2, '0');
    else if ((code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff) result += '\\u' + code.toString(16).padStart(4, '0');
    else result += character;
  }
  return result + '"';
}

export function assertYamlDepth(depth: number): void {
  if (depth > YAML_NESTING_LIMIT) {
    throw new Error(`A YAML document nests at most ${YAML_NESTING_LIMIT} levels deep, the depth YAML readers read. This one nests deeper.`);
  }
}

/**
 * Refuse a document nested deeper than a YAML reader reads, counting its nodes as `YamlSourcePolicy`
 * counts them: the root at depth 0, and each key, value and list entry one deeper than the node
 * holding it. Neither this library's reader nor SnakeYAML, which Java's reader uses, reads such a
 * document back. The `yaml` package's emitter recurses once for every level and exhausts the call
 * stack on a document a few hundred levels deep. A JSON document can nest that deeply, so a model read
 * from JSON is measured here, without recursion, before anything is emitted.
 */
function assertReadableDepth(root: unknown): void {
  const pending: Array<[unknown, number]> = [[root, 0]];
  while (pending.length > 0) {
    const [node, depth] = pending.pop()!;
    assertYamlDepth(depth);
    if (node === null || typeof node !== 'object' || ExactDecimal.isExact(node)) continue;
    for (const child of Array.isArray(node) ? node : Object.values(node)) {
      if (child !== undefined) pending.push([child, depth + 1]);
    }
  }
}

export class SimpleYamlSerializer {
  static serialize(obj: JsonNode): string {
    assertReadableDepth(obj);
    // SnakeYAML switches to explicit keys at 128 UTF-16 code units, and for an empty key or one
    // holding a line break. yaml's default threshold is 1024 rendered characters. Mark those scalar
    // keys as explicit, but retain their normal plain/quoted spelling through the custom scalar tag.
    const explicitKeys = new WeakMap<object, string>();
    const document = new YAML.Document(obj, {
      // An object the tree holds twice is written twice, as Java's writer writes it. An anchor and an
      // alias would let a document hold more aliases to a collection than a YAML reader takes.
      aliasDuplicateObjects: false,
      customTags: (tags) => [
        {
          tag: 'tag:yaml.org,2002:float',
          default: true,
          identify: (value: unknown) => ExactDecimal.isExact(value),
          resolve: (value: string) => ExactDecimal.forValue(value),
          stringify: (item: Scalar) => String(item.value),
        },
        ...tags.map((tag): (typeof tags)[number] =>
          typeof tag !== 'string' && tag.collection === undefined && tag.tag === 'tag:yaml.org,2002:str'
            ? {
                ...tag,
                stringify(item, context, onComment, onChompKeep) {
                  const explicit = explicitKeys.get(item);
                  if (explicit !== undefined) return explicit;
                  const rendered = tag.stringify!(item, context, onComment, onChompKeep);
                  return rendered.startsWith('"') ? quoteLikeJava(String(item.value)) : rendered;
                },
              }
            : typeof tag !== 'string' &&
                tag.collection === undefined &&
                (tag.tag === 'tag:yaml.org,2002:float' || tag.tag === 'tag:yaml.org,2002:int')
              ? {
                  ...tag,
                  stringify(item, context, onComment, onChompKeep) {
                    return typeof item.value === 'number' && Number.isFinite(item.value)
                      ? javaPlainDecimal(item.value)
                      : tag.stringify!(item, context, onComment, onChompKeep);
                  },
                }
              : tag,
        ),
      ],
    });
    visit(document, {
      Seq(_key, node, path) {
        const parent = path.at(-1);
        const besideIndicator = isSeq(parent) || (isPair(parent) && isScalar(parent.key) && explicitKeys.has(parent.key));
        if (!besideIndicator || node.items.length === 0) return;
        // SnakeYAML indents a list that starts on the line of a `-` or `:` two columns further than yaml does.
        const write = node.toString.bind(node);
        node.toString = (context, onComment, onChompKeep) =>
          context ? '  ' + write({ ...context, indent: context.indent + '  ' }, onComment, onChompKeep) : write();
      },
      Scalar(key, node, path) {
        if (key === 'key' && typeof node.value === 'string') {
          const quoted = yamlKeyNeedsQuoting(node.value);
          node.type = quoted ? Scalar.QUOTE_DOUBLE : Scalar.PLAIN;
          if (node.value.length >= 128 || node.value === '' || /[\n\u0085\u2028\u2029]/.test(node.value)) {
            explicitKeys.set(node, quoted ? quoteLikeJava(node.value) : node.value);
            node.type = Scalar.BLOCK_LITERAL;
          }
        } else if (key === 'value' && typeof node.value === 'string') {
          const pair = path.at(-1);
          if (
            isPair(pair) &&
            isScalar(pair.key) &&
            typeof pair.key.value === 'string' &&
            mayWriteYamlValuePlain(pair.key.value, node.value)
          ) {
            node.type = Scalar.PLAIN;
          }
        }
      },
    });
    return document.toString(options).trim() + '\n';
  }
}
