import { ValueConstraints } from './ValueConstraints';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { AbstractSchemaArtifact } from '../AbstractSchemaArtifact';

export abstract class TemplateField extends AbstractSchemaArtifact {
  public skos_altLabel: Array<string> | null = null;
  public skos_prefLabel: string | null = null;

  /**
   * Presentation flags a standalone field retains on itself, where a child field
   * receives them from its container's deployment info instead. `requiredValue`
   * and `recommendedValue` are parent-owned and remain `false` for standalone fields.
   */
  public hidden: boolean = false;
  public requiredValue: boolean = false;
  public recommendedValue: boolean = false;
  public continuePreviousLine: boolean = false;

  public valueConstraints: ValueConstraints = new ValueConstraints();
  public cedarFieldType: CedarFieldType = CedarFieldType.NULL;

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
