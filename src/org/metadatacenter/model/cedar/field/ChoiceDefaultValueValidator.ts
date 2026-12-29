/** What a stored default of a choice field has to be, checked by every reader of one. */
export class ChoiceDefaultValueValidator {
  /**
   * Refuse a default that is none of the field's options, in the words of Java's readers, which refuse
   * it too. An empty default is none, and a field without options constrains nothing yet.
   */
  static assertValid(valueConstraints: {
    readonly defaultValue: string | null;
    readonly literals: ReadonlyArray<{ label: string | null }>;
  }): void {
    const { defaultValue, literals } = valueConstraints;
    if (defaultValue === null || defaultValue === '' || literals.length === 0) return;
    if (!literals.some((literal) => literal.label === defaultValue)) throw new Error('Not one of the permitted choices.');
  }
}
