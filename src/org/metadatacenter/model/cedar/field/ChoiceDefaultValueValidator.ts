/** What a stored default of a choice field has to be, checked by every reader of one. */
export class ChoiceDefaultValueValidator {
  /** What a reader or the validator says of a single-choice field whose default is not the option it selects. */
  static readonly CONFLICT = 'The default of a single-choice field must be its selected option.';

  /** Whether a stated default names another option than the selected one. An empty default is none. */
  static conflicts(defaultValue: unknown, selected: unknown): boolean {
    return typeof defaultValue === 'string' && defaultValue !== '' && defaultValue !== selected;
  }

  static assertYaml(
    valueConstraints: {
      readonly defaultValue: string | null;
      readonly literals: ReadonlyArray<{ label: string | null; selectedByDefault: boolean }>;
    },
    selection: 'single' | 'multiple',
  ): void {
    if (!this.offers(valueConstraints)) throw new Error('Not one of the permitted choices at "default".');
    const { literals } = valueConstraints;
    if (new Set(literals.map((option) => option.label)).size !== literals.length)
      throw new Error('Option labels must be unique at "values".');
    if (selection === 'single' && literals.filter((option) => option.selectedByDefault).length > 1)
      throw new Error('A single-choice field can select only one option at "values".');
    const selected = literals.find((option) => option.selectedByDefault);
    if (selection === 'single' && selected !== undefined && this.conflicts(valueConstraints.defaultValue, selected.label))
      throw new Error(`${this.CONFLICT.replace(/\.$/, '')} at "default".`);
  }

  /**
   * Refuse a default that is none of the field's options, in the words of Java's readers, which refuse
   * it too. An empty default is none, and a field without options constrains nothing yet.
   */
  static assertValid(valueConstraints: {
    readonly defaultValue: string | null;
    readonly literals: ReadonlyArray<{ label: string | null }>;
  }): void {
    if (!this.offers(valueConstraints)) throw new Error('Not one of the permitted choices.');
  }

  private static offers(valueConstraints: {
    readonly defaultValue: string | null;
    readonly literals: ReadonlyArray<{ label: string | null }>;
  }): boolean {
    const { defaultValue, literals } = valueConstraints;
    return (
      defaultValue === null || defaultValue === '' || literals.length === 0 || literals.some((literal) => literal.label === defaultValue)
    );
  }
}
