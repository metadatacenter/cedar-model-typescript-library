import { TextPolicy } from '../../../../src/org/metadatacenter/policy/TextPolicy';

/**
 * What Java 17's String.equalsIgnoreCase answers for each pair, measured, in either order. Java maps
 * each character to one character, so a character whose full case mapping has several characters
 * compares by its single-character mapping.
 */
describe('two strings are equal ignoring case as Java decides it', () => {
  test.each([
    ['ß', 'ẞ', true],
    ['ß', 'SS', false],
    ['ΐ', 'ΐ', false],
    ['ΰ', 'ΰ', false],
    ['ﬅ', 'ﬆ', false],
    ['İ', 'i', true],
    ['İ', 'I', true],
    ['ı', 'i', true],
    ['ſ', 's', true],
    ['ϴ', 'θ', true],
    ['K', 'k', true],
    ['ᾀ', 'ᾈ', true],
    ['ᾳ', 'ᾼ', true],
    ['a', 'ab', false],
    ['xsd:int', 'xsd:İnt', true],
    ['xsd:dateTime', 'XSD:DATETİME', true],
  ])('%s and %s: %s', (a: string, b: string, equal: boolean) => {
    expect([TextPolicy.equalsIgnoreCase(a, b), TextPolicy.equalsIgnoreCase(b, a)]).toEqual([equal, equal]);
  });
});
