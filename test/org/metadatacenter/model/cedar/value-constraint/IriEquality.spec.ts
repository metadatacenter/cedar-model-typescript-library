import { sameIri } from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/IriEquality';

// Each answer is the one java.net.URI.equals gives.
test.each([
  ['https://example.org/a', 'HTTPS://Example.ORG/a', true],
  ['https://example.org/a', 'https://example.org/A', false],
  ['https://example.org/a', 'http://example.org/a', false],
  ['https://example.org/a%2fb', 'https://example.org/a%2Fb', true],
  ['https://example.org/A%2f', 'https://example.org/a%2F', false],
  ['https://example.org/%62', 'https://example.org/b', false],
  ['https://example.org/./a', 'https://example.org/a', false],
  ['https://example.org/a', 'https://example.org:/a', true],
  ['https://example.org/a', 'https://example.org:443/a', false],
  ['https://example.org:443/a', 'https://example.org:0443/a', true],
  ['https://u@example.org/a', 'https://u@EXAMPLE.org/a', true],
  ['https://u@example.org/a', 'https://U@example.org/a', false],
  ['https://@example.org/a', 'https://example.org/a', false],
  ['https://192.168.0.1/a', 'https://192.168.0.1:/a', true],
  ['https://[2001:DB8::A]/a', 'https://[2001:db8::a]/a', true],
  // An authority that is no host name is compared as spelled, but for its percent escapes.
  ['https://my_host/a', 'https://My_host/a', false],
  ['https://my_h%2fo/a', 'https://my_h%2Fo/a', true],
  ['https://my_host/a', 'https://my_host:/a', false],
  ['https://example.1/a', 'https://EXAMPLE.1/a', false],
  ['urn:a%2fb', 'URN:a%2Fb', true],
  ['urn:a', 'urn:A', false],
])('%j and %j are the same IRI: %s', (a, b, same) => {
  expect(sameIri(a, b)).toBe(same);
  expect(sameIri(b, a)).toBe(same);
});
