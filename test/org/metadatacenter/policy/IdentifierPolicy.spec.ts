import { IdentifierPolicy } from '../../../../src/org/metadatacenter/policy/IdentifierPolicy';

/** The `uri` format as the server's validator checks it: an IRI reference, relative or absolute, as spelled. */
test.each([
  ['https://example.org/caf\u00e9', true],
  ['https://example.org/Niger\u00a0NER', true],
  ['tmp-123', true],
  ['', true],
  ['https://example.org/a b', false],
  ['https://example.org/%xx', false],
  ['https://example.org/a#b#c', false],
  ['://example.org/a', false],
  ['https://example.org/\ue000', false],
])('%s: the uri format admits it %s', (value, admitted) => {
  expect(IdentifierPolicy.matchesUriFormat(value)).toBe(admitted);
});

test('URI character validation preserves the per-character verdict across Unicode', () => {
  const disagreements: number[] = [];
  for (let codePoint = 0; codePoint <= 0x10ffff; codePoint++) {
    const character = String.fromCodePoint(codePoint);
    // The previous character-by-character rule is the independent compatibility oracle.
    const forbidden =
      character.charCodeAt(0) <= 0x20 ||
      (character.charCodeAt(0) >= 0x7f && character.charCodeAt(0) <= 0x9f) ||
      /\p{Z}/u.test(character);
    let rejected = false;
    try {
      IdentifierPolicy.assertIdentifierCharacters(`https://example.org/${character}`, 'value');
    } catch {
      rejected = true;
    }
    if (rejected !== forbidden) disagreements.push(codePoint);
  }
  expect(disagreements).toEqual([]);
});

test.each([
  ['https://example.org/plain', true],
  ['https://example.org/%20', true],
  ['https://example.org/caf\u00e9', true],
  ['https://example.org/\u00a0', true],
  ['https://example.org/\u{1f600}', true],
  ['https://example.org/\ud800', false],
  ['https://example.org/\u009f', false],
  ['https://example.org/\ue000', false],
  ['https://example.org/?q=\ue000', true],
  ['https://example.org/#\ue000', false],
  ['https://example.org/caf\u00e9%xx', false],
  ['https://example.org/caf\u00e9#a#b', false],
  ['1bad:caf\u00e9', false],
])('ASCII and Unicode field IRI validation: %s is admitted %s', (value, admitted) => {
  expect(IdentifierPolicy.isValidFieldValue(value)).toBe(admitted);
});

test('URI diagnostics retain their order and the supplied property name', () => {
  expect(() => IdentifierPolicy.assertIdentifierCharacters('1bad:a b#c#d', '@id')).toThrow(
    'Invalid URI at "@id": unescaped space or control character.',
  );
  expect(() => IdentifierPolicy.assertIdentifierCharacters('1bad:ab#c#d', '@id')).toThrow(
    'Invalid URI at "@id": more than one fragment delimiter.',
  );
  expect(() => IdentifierPolicy.assertIdentifierCharacters('1bad:ab#c', '@id')).toThrow('Invalid URI at "@id": malformed scheme.');
});
