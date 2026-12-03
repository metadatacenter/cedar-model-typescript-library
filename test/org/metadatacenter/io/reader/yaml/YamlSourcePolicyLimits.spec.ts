import { ExactDecimal, NumericPolicy, YamlSourcePolicy } from '../../../../../../src';

/**
 * The YAML source limits Java's reader applies: SnakeYAML's on a document's code points, the depth of its
 * nodes, its aliases to collections and the length of a plain scalar it resolves, and `ArtifactSourceParser`'s
 * on the nodes an alias expansion reads. Java's `ArtifactSourceParserTest` pins the same boundaries.
 */
const LIMIT = 3 * 1024 * 1024;

/** A document of exactly `codePoints` code points: a prefix, one quoted string, and an ending. */
function sized(prefix: string, codePoints: number, unit: string, ending: string): string {
  const start = prefix + 'x: "';
  const end = '"' + ending;
  return start + unit.repeat(codePoints - [...start].length - [...end].length) + end;
}

describe('the YAML source limits', () => {
  test.each<[string, string, number]>([
    ['', '\n', 1],
    ['', '\r\n', 2],
    ['', '', 0],
    ['---\n', '\n', 4],
    ['# c\n---\n', '\n', 8],
    ['%YAML 1.2\n---\n', '\n', 11],
  ])('count the code points of %j ending %j as SnakeYAML does', (prefix, ending, extra) => {
    expect(Object.keys(YamlSourcePolicy.parse(sized(prefix, LIMIT + extra, 'a', ending)))).toEqual(['x']);
    expect(() => YamlSourcePolicy.parse(sized(prefix, LIMIT + extra + 1, 'a', ending))).toThrow('code point limit');
  });

  test('count a character outside the basic plane as one code point', () => {
    expect(Object.keys(YamlSourcePolicy.parse(sized('', LIMIT + 1, '\u{1F600}', '\n')))).toEqual(['x']);
    expect(() => YamlSourcePolicy.parse(sized('', LIMIT + 2, '\u{1F600}', '\n'))).toThrow('code point limit');
  });

  test('count each use of an aliased scalar toward the expansion limit, but not the alias itself', () => {
    // The root, the scalar, the list and each use of the scalar: a million nodes exactly.
    expect(Object.keys(YamlSourcePolicy.parse('a: &A v\nx: [' + '*A,'.repeat(999_996) + '*A]\n'))).toEqual(['a', 'x']);
    expect(() => YamlSourcePolicy.parse('a: &A v\nx: [' + '*A,'.repeat(999_997) + '*A]\n')).toThrow('alias expansion limit');
  });

  test('take fifty aliases to collections and refuse the fifty-first', () => {
    const aliases = (count: number) => 'b: &A {k: v}\n' + Array.from({ length: count }, (_, i) => `r${i}: *A\n`).join('');
    expect(Object.keys(YamlSourcePolicy.parse(aliases(50)))).toHaveLength(51);
    expect(() => YamlSourcePolicy.parse(aliases(51))).toThrow('aliases to collections');
  });

  test('count an alias as a node where it stands, adding no depth for its target', () => {
    const nested = (depth: number, leaf: string) => '{a: '.repeat(depth) + leaf + '}'.repeat(depth);
    expect(Object.keys(YamlSourcePolicy.parse(`b: &B ${nested(30, '1')}\nx: ${nested(30, '*B')}\n`))).toEqual(['b', 'x']);
    expect(Object.keys(YamlSourcePolicy.parse(`a: &A v\nx: ${nested(49, '*A')}\n`))).toEqual(['a', 'x']);
    expect(() => YamlSourcePolicy.parse(`a: &A v\nx: ${nested(50, '*A')}\n`)).toThrow('nesting limit');
  });

  test('read a plain number longer than SnakeYAML resolves as text, and a tagged one as a number', () => {
    const digits = '7'.repeat(1024);
    const resolved: unknown = YamlSourcePolicy.parse(`n: ${digits}\n`).n;
    expect(ExactDecimal.isExact(resolved)).toBe(true);
    expect(NumericPolicy.compare(String(resolved), digits)).toBe(0);
    expect(YamlSourcePolicy.parse(`n: ${digits}7\n`).n).toBe(digits + '7');
    expect(YamlSourcePolicy.parse(`n: 0.${digits.substring(1)}\n`).n).toBe('0.' + digits.substring(1));
    expect(ExactDecimal.isExact(YamlSourcePolicy.parse(`n: !!int ${digits}7\n`).n)).toBe(true);
  });

  test('refuse an alias to no anchor', () => {
    expect(() => YamlSourcePolicy.parse('a: *missing\n')).toThrow();
  });
});
