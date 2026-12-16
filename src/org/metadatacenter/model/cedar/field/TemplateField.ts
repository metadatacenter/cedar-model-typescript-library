import { ModelDrafts } from '../ModelCopies';
import { ValueConstraints } from './ValueConstraints';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { AbstractSchemaArtifact } from '../AbstractSchemaArtifact';
import { ValueConstraintReference } from '../value-constraint/ValueConstraintReference';

export abstract class TemplateField extends AbstractSchemaArtifact {
  public readonly skos_altLabel: ReadonlyArray<string> | null = null;
  public readonly skos_prefLabel: string | null = null;

  /**
   * Presentation flags a standalone field retains on itself, where a child field
   * receives them from its container's deployment info instead. `requiredValue`
   * and `recommendedValue` are parent-owned and remain `false` for standalone fields.
   */
  public readonly hidden: boolean = false;
  public readonly requiredValue: boolean = false;
  public readonly recommendedValue: boolean = false;
  public readonly continuePreviousLine: boolean = false;

  public readonly valueConstraints: ValueConstraints = ModelDrafts.create(() => new ValueConstraints());
  public readonly valueConstraintRef: ValueConstraintReference | null = null;
  public readonly valueConstraintResolved: boolean = true;
  public readonly cedarFieldType: CedarFieldType = CedarFieldType.NULL;

  public hasValueConstraintRef(): boolean {
    return this.valueConstraintRef !== null;
  }

  public isUnresolvedValueConstraint(): boolean {
    return this.valueConstraintRef !== null && !this.valueConstraintResolved;
  }

  public requiresExtendedModelVersion(): boolean {
    return this.valueConstraintRef !== null;
  }

  override isMultiInstanceByDefinition(): boolean {
    return false;
  }

  override isSingleInstanceByDefinition(): boolean {
    return false;
  }

  supportsValueRecommendation(): boolean {
    return false;
  }
}
