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
      character.charCodeAt(0) <= 0x20 || (character.charCodeAt(0) >= 0x7f && character.charCodeAt(0) <= 0x9f) || /\p{Z}/u.test(character);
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

/** What Java's IriReference answers for a field value's characters, measured. */
test.each([
  ['https://example.org/a<b', false],
  ['https://example.org/a>b', false],
  ['https://example.org/a"b', false],
  ['https://example.org/a{b', false],
  ['https://example.org/a|b', false],
  ['https://example.org/a\\b', false],
  ['https://example.org/a^b', false],
  ['https://example.org/a`b', false],
  ['https://example.org/%4g', false],
  ['https://example.org/%4', false],
  ['https://example.org/%4a', true],
  ['https://example.org/\u0080', false],
  ['https://example.org/\u009f', false],
  ['https://example.org/ ', true],
  ['https://example.org/a?', true],
  ['https://example.org/a#b?', false],
  ['https://example.org/a?b#', false],
])('%j: a field value takes it %s', (value, accepted) => {
  expect(IdentifierPolicy.isValidFieldValue(value)).toBe(accepted);
});

/** What Java's IdentifierPolicy answers for an identifier, measured. */
test.each([
  ['a/b:c', false],
  ['a:b', true],
  ['https://example.org/a', true],
])('%s: an identifier takes it %s', (value, accepted) => {
  expect(IdentifierPolicy.isValid(value)).toBe(accepted);
});

/** Where Java's IriReference takes a square bracket, measured. */
test.each([
  ['https://example.org/a[b', false],
  ['https://example.org/a]b', false],
  ['a[b', false],
  ['/a[b]', false],
  ['https://example.org/caf\u00e9[1]', false],
  ['https://example.org/a?b[c]=1', true],
  ['https://example.org/a#b[1]', true],
  ['urn:a[b', true],
  ['https://[::1]', true],
  ['https://user@[1:2:3:4:5:6:7:8]:80/a', true],
  ['https://[::ffff:127.0.0.1]/a', true],
  ['https://[::1%25eth0]/a', true],
  ['https://[::1%eth0]/a', true],
  ['https://[::1]/a[b', false],
  ['https://[1:2:3]/a', false],
  ['https://[1:2:3:4:5:6:7:8:9]/a', false],
  ['https://[::127.0.0.256]/a', false],
  ['https://[::1]a/b', false],
  ['https://[a::b::c]/a', false],
  ['https://[]/a', false],
])('%s: a square bracket there is taken %s', (value, accepted) => {
  expect(IdentifierPolicy.isValidFieldValue(value)).toBe(accepted);
});

test('reads null as no identifier, and refuses a value that is no string', () => {
  expect(() => IdentifierPolicy.assertIdentifierCharacters(null, 'value')).not.toThrow();
  // A JSON caller can hand over any value; Reflect.apply passes one the signature does not admit.
  const read = () => Reflect.apply(IdentifierPolicy.assertFieldIri, IdentifierPolicy, [['https://example.org/a'], 'value']);
  expect(read).toThrow('Invalid URI/IRI at "value": expected string.');
});

test.each([
  ['https://example.org/resource', true],
  ['https://example.org/resource?a=1#frag', true],
  ['urn:isbn:0451450523', true],
  ['https://', false],
  // java.net.URI lets a fragment follow an empty authority.
  ['https://#frag', true],
  ['https://example.org/a#b#c', false],
  ['https://example.org/a b', false],
  ['https://example.org/%20', true],
  ['https://example.org/%zz', false],
  ['1bad://example.org/a', false],
])('ASCII fast-path parity for %j: admitted %s', (value, admitted) => {
  expect(IdentifierPolicy.isValid(value)).toBe(admitted);
  expect(IdentifierPolicy.isValidFieldValue(value)).toBe(admitted);
});
