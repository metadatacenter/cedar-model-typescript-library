import { ModelDrafts } from '../ModelCopies';
import { ValueConstraints } from './ValueConstraints';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { AbstractSchemaArtifact } from '../AbstractSchemaArtifact';
import { ValueConstraintReference } from '../value-constraint/ValueConstraintReference';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';

const NO_INSTANCE_TYPE_FIELD_TYPES: ReadonlySet<CedarFieldType> = new Set([
  CedarFieldType.NUMERIC,
  CedarFieldType.TEMPORAL,
  CedarFieldType.DURATION,
  CedarFieldType.BOOLEAN,
  CedarFieldType.ATTRIBUTE_VALUE,
  CedarFieldType.STATIC_PAGE_BREAK,
  CedarFieldType.STATIC_SECTION_BREAK,
  CedarFieldType.STATIC_IMAGE,
  CedarFieldType.STATIC_RICH_TEXT,
  CedarFieldType.STATIC_YOUTUBE,
]);

export abstract class TemplateField extends AbstractSchemaArtifact {
  public readonly skos_altLabel: ReadonlyArray<string> | null = null;
  public readonly skos_prefLabel: string | null = null;
  private instanceTypes: string[] = [];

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

  public supportsInstanceType(): boolean {
    return this.cedarFieldType !== CedarFieldType.NULL && !NO_INSTANCE_TYPE_FIELD_TYPES.has(this.cedarFieldType);
  }

  get instanceTypeSpecifications(): string[] {
    return [...this.instanceTypes];
  }

  set instanceTypeSpecifications(types: string[]) {
    if (!Array.isArray(types)) {
      throw new Error('Instance types must be unique absolute IRIs');
    }
    if (types.length > 0 && !this.supportsInstanceType()) {
      throw new Error(`Field type "${this.cedarFieldType.getValue()}" cannot restrict answer @type / instanceType.`);
    }
    if (types.some((type) => !IdentifierPolicy.isValid(type)) || new Set(types).size !== types.length) {
      throw new Error('Instance types must be unique absolute IRIs');
    }
    this.instanceTypes = [...types];
  }

  get instanceTypeSpecification(): string | null {
    return this.instanceTypeSpecifications[0] ?? null;
  }

  set instanceTypeSpecification(value: string | null) {
    this.instanceTypeSpecifications = value === null ? [] : [value];
  }
}
