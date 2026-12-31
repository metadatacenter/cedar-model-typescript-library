/** What a stored default of a choice field has to be, checked by every reader of one. */
export class ChoiceDefaultValueValidator {
  static assertYaml(
    valueConstraints: {
      readonly defaultValue: string | null;
      readonly literals: ReadonlyArray<{ label: string | null; selectedByDefault: boolean }>;
    },
    selection: 'single' | 'multiple',
  ): void {
    this.assertValid(valueConstraints);
    const { literals } = valueConstraints;
    if (new Set(literals.map((option) => option.label)).size !== literals.length) throw new Error('Option labels must be unique.');
    if (selection === 'single' && literals.filter((option) => option.selectedByDefault).length > 1)
      throw new Error('A single-choice field can select only one option.');
  }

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
