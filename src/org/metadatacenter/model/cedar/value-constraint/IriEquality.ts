// An authority java.net.URI splits into user information, host and port. The host is a name whose last
// label starts with a letter, an IPv4 address or a bracketed IPv6 address.
const serverAuthority =
  /^([^@]*@)?((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)*[A-Za-z](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.?|\d{1,3}(?:\.\d{1,3}){3}|\[[^\]]*\])(?::(\d*))?$/;

const lowerCaseEscapes = (text: string): string => text.replace(/%[0-9A-Fa-f]{2}/g, (escape) => escape.toLowerCase());

/** One spelling for every IRI java.net.URI holds equal. It serves comparison only and is never stored. */
export function comparisonForm(iri: string): string {
  const scheme = /^[A-Za-z][A-Za-z0-9+.-]*:/.exec(iri)?.[0] ?? '';
  const rest = iri.slice(scheme.length);
  const authority = /^\/\/([^/?#]*)/.exec(rest);
  const server = authority && serverAuthority.exec(authority[1]);
  if (!server) return scheme.toLowerCase() + lowerCaseEscapes(rest);
  const [, userInformation = '', host, digits] = server;
  const port = digits ? ':' + Number(digits) : '';
  const path = lowerCaseEscapes(rest.slice(authority[0].length));
  return `${scheme.toLowerCase()}//${lowerCaseEscapes(userInformation)}${host.toLowerCase()}${port}${path}`;
}

/**
 * Whether two IRIs are equal as java.net.URI compares them: ignoring case in the scheme, the host and
 * percent escapes, and comparing ports as numbers. Nothing else is normalized.
 */
export function sameIri(a: string, b: string): boolean {
  return a === b || comparisonForm(a) === comparisonForm(b);
}
