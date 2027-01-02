// Controls and Unicode separators are forbidden in URI spellings. Keep this check outside
// the per-character IRI walk: identifiers are validated repeatedly while editors render.
// eslint-disable-next-line no-control-regex
const forbiddenUriCharacters = /[\u0000-\u0020\u007f-\u009f\p{Z}]/u;

// Fast-path for common valid absolute ASCII IRIs without percent-escapes or brackets.
const fastAbsoluteAsciiIri =
  // eslint-disable-next-line no-control-regex
  /^[A-Za-z][A-Za-z0-9+.-]*:(?!\/\/$)[^\u0000-\u0020\u007f-\uffff#%<>"{}|\\^`[\]]+(?:#[^\u0000-\u0020\u007f-\uffff#%<>"{}|\\^`[\]]*)?$/;

// An authority whose host is a bracketed IPv6 address: user information, address, zone and port.
const bracketedAuthority = /^(?:[^@[\]]*@)?\[([0-9A-Fa-f:.]+)(?:%[A-Za-z0-9_.]+)?\](?::\d*)?$/;
const iriScheme = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const authorityOf = /^(?:[A-Za-z][A-Za-z0-9+.-]*:)?\/\/([^/?#]*)/;

function isIpv6Address(text: string): boolean {
  const halves = text.split('::');
  if (halves.length > 2) return false;
  let octets = 0;
  for (const [index, half] of halves.entries()) {
    if (half === '') {
      if (halves.length === 1) return false;
      continue;
    }
    const groups = half.split(':');
    for (const [position, group] of groups.entries()) {
      if (/^[0-9A-Fa-f]{1,4}$/.test(group)) octets += 2;
      else if (index === halves.length - 1 && position === groups.length - 1 && isIpv4Address(group)) octets += 4;
      else return false;
    }
  }
  return halves.length === 2 ? octets < 16 : octets === 16;
}

function isIpv4Address(text: string): boolean {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/**
 * Whether every bracket is where java.net.URI takes one: around an IPv6 host, in a query or fragment,
 * or in an identifier such as a URN, whose scheme no slash follows. A path takes none.
 */
function bracketsAreAllowed(raw: string): boolean {
  if (/^[A-Za-z][A-Za-z0-9+.-]*:[^/#]/.test(raw)) return true;
  const authority = authorityOf.exec(raw);
  const path = raw.slice(authority?.[0].length ?? 0).split(/[?#]/, 1)[0];
  if (/[[\]]/.test(path)) return false;
  if (!authority || !/[[\]]/.test(authority[1])) return true;
  const address = bracketedAuthority.exec(authority[1]);
  return address !== null && isIpv6Address(address[1]);
}

/** Pure identifier checks shared by model readers and UI; no URL normalization. */
export abstract class IdentifierPolicy {
  /** Match Java URI's whitespace, fragment and scheme checks; never rewrite identifiers. */
  public static assertIdentifierCharacters(raw: string | null, key: string): void {
    if (raw === null) return;
    if (forbiddenUriCharacters.test(raw)) {
      throw new Error(`Invalid URI at "${key}": unescaped space or control character.`);
    }
    if (raw.indexOf('#') !== raw.lastIndexOf('#')) {
      throw new Error(`Invalid URI at "${key}": more than one fragment delimiter.`);
    }
    // A colon before any slash, query or fragment denotes a scheme in java.net.URI.
    const prefix = raw.split(/[/?#]/, 1)[0];
    if (prefix.includes(':') && !iriScheme.test(raw)) {
      throw new Error(`Invalid URI at "${key}": malformed scheme.`);
    }
  }

  /** RFC 3987 field identifiers: validate characters without normalizing RDF identity. */
  public static assertFieldIri(raw: string | null, key: string): void {
    if (raw === null) return;
    if (raw === '') throw new Error(`An empty string is not a URI at "${key}"; write null or leave the key out where there is no value.`);
    if (typeof raw !== 'string') throw new Error(`Invalid URI/IRI at "${key}": expected string.`);
    if (fastAbsoluteAsciiIri.test(raw)) return;
    let query = false;
    let fragment = false;
    for (const character of raw) {
      const cp = character.codePointAt(0)!;
      if (character === '#') {
        fragment = true;
        query = false;
      } else if (character === '?' && !fragment) query = true;
      if (cp < 0x80) {
        if (cp <= 0x20 || cp === 0x7f || '<>"{}|\\^`'.includes(character)) {
          throw new Error(`Invalid URI/IRI at "${key}": unescaped space, control or forbidden character.`);
        }
      } else {
        const ucs =
          (cp >= 0xa0 && cp <= 0xd7ff) ||
          (cp >= 0xf900 && cp <= 0xfdcf) ||
          (cp >= 0xfdf0 && cp <= 0xffef) ||
          (cp >= 0x10000 && cp <= 0xdfffd && (cp & 0xffff) <= 0xfffd) ||
          (cp >= 0xe1000 && cp <= 0xefffd);
        const privateChar = (cp >= 0xe000 && cp <= 0xf8ff) || (cp >= 0xf0000 && cp <= 0xffffd) || (cp >= 0x100000 && cp <= 0x10fffd);
        if (!ucs && !(query && privateChar)) throw new Error(`Invalid URI/IRI at "${key}": forbidden Unicode character.`);
      }
    }
    if (/[[\]]/.test(raw) && !bracketsAreAllowed(raw)) {
      throw new Error(`Invalid URI/IRI at "${key}": a square bracket outside an IPv6 host, a query or a fragment.`);
    }
    // An IPv6 host may name its zone after a percent sign that escapes nothing.
    const escaped = raw.replace(/^([^/?#]*\/\/[^/?#%\]]*\[[0-9A-Fa-f:.]+)%(?=[A-Za-z0-9_.]+\])/, '$1');
    if (/%(?![0-9a-fA-F]{2})/.test(escaped)) throw new Error(`Invalid URI/IRI at "${key}": malformed percent escape.`);
    const scheme = iriScheme.exec(raw)?.[0] ?? '';
    const specific = raw.slice(scheme.length);
    if ((scheme && (!specific || specific.startsWith('#'))) || specific === '//') {
      throw new Error(`Invalid URI/IRI at "${key}": missing scheme-specific part or authority.`);
    }
    // Keep the existing scheme/fragment checks, using an ASCII transport spelling only for validation.
    const transport = /[\u0080-\uffff]/.test(raw)
      ? Array.from(raw, (c) => (c.codePointAt(0)! >= 0x80 ? encodeURIComponent(c) : c)).join('')
      : raw;
    this.assertIdentifierCharacters(transport, key);
  }

  /**
   * An IRI anywhere but a field's value, as the Java readers judge one: RFC 3987 characters, and
   * none of the space separators a java.net.URI cannot hold as spelled. A field's value keeps its
   * spelling and so takes those, through `assertFieldIri` alone. Whether an empty string means
   * absence differs by position, so each position decides that itself.
   */
  public static assertIri(raw: string | null, key: string): void {
    if (raw === null || raw === '') return;
    if (typeof raw !== 'string') throw new Error(`Invalid URI at "${key}": expected a string.`);
    if (fastAbsoluteAsciiIri.test(raw)) return;
    this.assertFieldIri(raw, key);
    this.assertIdentifierCharacters(raw, key);
  }

  /**
   * Whether the JSON readers refuse this `@language` of a template, element or field. Java reads every
   * text entry of a context as an IRI, so text that `assertIri` refuses, such as "a b", is refused. A
   * value that is not text, and the empty string, are read as no language. Whether text that is read
   * is a language tag is for validation.
   */
  public static isRefusedSchemaLanguage(language: unknown): boolean {
    if (typeof language !== 'string') return false;
    try {
      this.assertIri(language, '@language');
      return false;
    } catch {
      return true;
    }
  }

  /**
   * An identifier, as the Java readers judge one: an IRI `assertIri` takes that is also absolute.
   * Every IRI outside a field's value is one, except a nested child's temporary `@id`, which the
   * server replaces on a write, and an action's `sourceUri`, where the legacy editor writes
   * `template`. Null is absence; the empty string is a relative reference and is refused.
   */
  public static assertIdentifier(raw: string | null, key: string): void {
    if (raw === null) return;
    if (raw === '') this.assertFieldIri(raw, key);
    this.assertIri(raw, key);
    if (!iriScheme.test(raw)) {
      throw new Error(`Invalid URI at "${key}": an identifier must be an absolute IRI.`);
    }
  }

  /**
   * Whether the `uri` format the meta-schemas name admits a value, as the server's validator checks
   * it: an RFC 3987 IRI reference, relative or absolute, spelled as given, which is what
   * `assertFieldIri` takes. The empty string is a relative reference and passes. Where a position
   * needs more, an absolute identifier say, the validator asks for it separately.
   */
  public static matchesUriFormat(value: string): boolean {
    return value === '' || this.isValidFieldValue(value);
  }

  public static isValid(value: string): boolean {
    if (typeof value !== 'string') return false;
    try {
      this.assertIdentifier(value, 'value');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Syntax check for a standalone absolute IRI: slash-led hierarchical IRIs, URNs (including short
   * ones), and recognizable opaque forms, refusing bare `prefix:name` CURIEs.
   */
  public static matchesStandaloneSyntax(value: string): boolean {
    return /^(?:https?:\/\/[^/?#]+|(?!https?:)[a-z][a-z0-9+.-]*:\/|urn:[^/?#]|mailto:[^@]+@.+|did:[a-z0-9]+:.+|doi:10\.[0-9]+\/.+|tag:[^,]+,[0-9]{4}[^:]*:.+|tel:\+[0-9]|data:[^,]*,)/i.test(
      value,
    );
  }

  /**
   * As in Java's `IdentifierPolicy.isStandalone`, a bare scheme:word could be a prefixed name. Accept
   * slash-led hierarchical IRIs, URNs (including short ones) and recognizable opaque forms.
   */
  public static isValidAnnotationKey(value: string): boolean {
    return this.isValid(value) && this.matchesStandaloneSyntax(value);
  }

  /** Field values retain the RFC 3987 spelling, including Unicode spaces. */
  public static isValidFieldValue(value: string): boolean {
    if (typeof value !== 'string') return false;
    try {
      this.assertFieldIri(value, 'value');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * The existing editor contract also requires an HTTP(S) address to have a host, and every IRI must
   * be written in full (refusing prefixed names such as `schema:name`).
   * URL is used only for that check: its normalized serialization is never stored.
   */
  public static isValidAuthoringIri(value: string, fieldValue = false): boolean {
    if (!iriScheme.test(value)) return false;
    if (!(fieldValue ? this.isValidFieldValue(value) : this.isValid(value))) return false;
    if (!this.matchesStandaloneSyntax(value)) return false;
    if (!/^https?:/i.test(value)) return true;
    if (!/^https?:\/\//i.test(value)) return false;
    try {
      return new URL(value).hostname.length > 0;
    } catch {
      return false;
    }
  }
}
