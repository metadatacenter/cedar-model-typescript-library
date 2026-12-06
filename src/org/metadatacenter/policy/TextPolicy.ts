/** Stable CEDAR text rules. Validation never trims or normalizes stored spelling. */
export class TextPolicy {
  private constructor() {}

  /** Pinned Java 17 blankness; deliberately differs from JavaScript trim and Unicode White_Space. */
  public static isBlank(value: string): boolean {
    for (const character of value) if (!this.isBlankCodePoint(character.codePointAt(0)!)) return false;
    return true;
  }

  public static isBlankCodePoint(cp: number): boolean {
    return (
      (cp >= 0x09 && cp <= 0x0d) ||
      (cp >= 0x1c && cp <= 0x20) ||
      cp === 0x1680 ||
      (cp >= 0x2000 && cp <= 0x2006) ||
      (cp >= 0x2008 && cp <= 0x200a) ||
      cp === 0x2028 ||
      cp === 0x2029 ||
      cp === 0x205f ||
      cp === 0x3000
    );
  }

  /** JSON Schema length, distinct from UTF-16 layout offsets and displayed graphemes. */
  public static codePointLength(value: string): number {
    return Array.from(value).length;
  }

  /**
   * Whether two strings are equal ignoring case, as Java's `String.equalsIgnoreCase` decides it: the
   * same length, and at each position the same character, the same upper case, or the same lower case
   * of the upper cases. Java maps each character to one character. JavaScript applies the full case
   * mappings, which take some characters to several, as the upper case of U+00DF is "SS". Where the
   * full mapping yields more than one character, the single-character mapping is used instead.
   */
  public static equalsIgnoreCase(a: string, b: string): boolean {
    const left = Array.from(a);
    const right = Array.from(b);
    if (a.length !== b.length || left.length !== right.length) return false;
    return left.every((character: string, index: number) => {
      const other = right[index];
      const upper = this.upperCase(character);
      const otherUpper = this.upperCase(other);
      return character === other || upper === otherUpper || this.lowerCase(upper) === this.lowerCase(otherUpper);
    });
  }

  /**
   * The single-character upper case of a character, or the character itself where its full upper case
   * has several characters. Java's single-character upper case of such a character is the character
   * itself, except for a Greek letter with a subscript iota, whose upper case is its title case letter.
   * Both of those lower to the letter, so comparing lower cases still gives Java's answer.
   */
  private static upperCase(character: string): string {
    const mapped = character.toUpperCase();
    return Array.from(mapped).length === 1 ? mapped : character;
  }

  /**
   * The single-character lower case of a character. U+0130 is the one character whose full lower case
   * has two characters; its single-character lower case is U+0069.
   */
  private static lowerCase(character: string): string {
    if (character === 'İ') return 'i';
    const mapped = character.toLowerCase();
    return Array.from(mapped).length === 1 ? mapped : character;
  }

  /** Explicit authoring affordance only, never a reader/writer or identity normalization. */
  public static trimInputPadding(value: string): string {
    const pad = ' \t\n\r';
    let start = 0,
      end = value.length;
    while (start < end && pad.includes(value[start])) start++;
    while (end > start && pad.includes(value[end - 1])) end--;
    return value.slice(start, end);
  }
}
