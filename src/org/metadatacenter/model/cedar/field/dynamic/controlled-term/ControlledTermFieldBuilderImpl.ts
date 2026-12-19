import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { ControlledTermField } from './ControlledTermField';
import { ValueConstraintsControlledTermField } from './ValueConstraintsControlledTermField';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ControlledTermFieldBuilder } from './ControlledTermFieldBuilder';
import { ControlledTermFieldImpl } from './ControlledTermFieldImpl';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';
import { ValueConstraintCodedProjection, ValueConstraintRegistry } from '../../../value-constraint/ValueConstraintCodedProjection';

export class ControlledTermFieldBuilderImpl extends TemplateFieldBuilder implements ControlledTermFieldBuilder {
  private valueConstraints: ValueConstraintsControlledTermField = ModelDrafts.create(() => new ValueConstraintsControlledTermField());
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;
  private boundRegistry: ValueConstraintRegistry | null = null;

  private constructor() {
    super();
  }

  public static create(): ControlledTermFieldBuilder {
    return new ControlledTermFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: ControlledTermDefaultValue): ControlledTermFieldBuilder {
    mutable(this.valueConstraints).defaultValue = ModelCopies.snapshot(defaultValue);
    return this;
  }

  public addOntology(ontology: ControlledTermOntology): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.ontologies).push(ModelCopies.snapshot(ontology));
    return this;
  }

  public addValueSet(valueSet: ControlledTermValueSet): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.valueSets).push(ModelCopies.snapshot(valueSet));
    return this;
  }

  public addClass(cls: ControlledTermClass): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.classes).push(ModelCopies.snapshot(cls));
    return this;
  }

  public addBranch(branch: ControlledTermBranch): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.branches).push(ModelCopies.snapshot(branch));
    return this;
  }

  public addAction(action: ControlledTermAction): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.actions).push(ModelCopies.snapshot(action));
    return this;
  }

  /** Whether the field admits inactive (obsolete or retired) terms. Defaults to false. */
  public withIncludeInactive(includeInactive: boolean): ControlledTermFieldBuilder {
    if (typeof includeInactive !== 'boolean') {
      throw new Error('includeInactive must be a boolean.');
    }
    mutable(this.valueConstraints).includeInactive = includeInactive;
    return this;
  }

  public withValueConstraintRef(ref: ValueConstraintReference | null): ControlledTermFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    this.boundRegistry = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint, registry?: ValueConstraintRegistry): ControlledTermFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a controlled-term field.');
    }
    if (!definition.rules.datatype.isIri()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a controlled-term field.`);
    }
    this.boundDefinition = definition;
    this.boundRegistry = registry ?? null;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): ControlledTermField {
    const hasInlineRules =
      this.valueConstraints.ontologies.length > 0 ||
      this.valueConstraints.classes.length > 0 ||
      this.valueConstraints.branches.length > 0 ||
      this.valueConstraints.valueSets.length > 0 ||
      this.valueConstraints.actions.length > 0 ||
      this.valueConstraints.includeInactive;
    if (this.valueConstraintRef !== null && hasInlineRules) {
      throw new Error('Cannot combine inline controlled-term rules with a value constraint reference.');
    }

    const controlledTermField = ModelDrafts.create(() => ControlledTermFieldImpl.buildEmpty());
    super.buildInternal(controlledTermField);

    if (this.boundDefinition !== null) {
      // Flat rules keep the legacy grouped arrays. Composed rules carry values and exclude, with each
      // reference resolved from the registry to a self-contained snapshot of the revision it names.
      const projection = ValueConstraintCodedProjection.projectField(
        this.boundDefinition,
        ValueConstraintCodedProjection.createContext(this.boundRegistry),
        '',
      );
      const projected = ModelDrafts.create(() => new ValueConstraintsControlledTermField());
      mutable(projected).defaultValue = this.valueConstraints.defaultValue;
      mutable(projected).ontologies = [...projection.ontologies];
      mutable(projected).classes = [...projection.classes];
      mutable(projected).branches = [...projection.branches];
      mutable(projected).valueSets = [];
      mutable(projected).actions = [];
      mutable(projected).values = [...projection.values];
      mutable(projected).exclude = [...projection.exclude];
      mutable(projected).includeInactive = projection.includeInactive;
      controlledTermField.valueConstraints = projected;
    } else {
      controlledTermField.valueConstraints = this.valueConstraints;
    }

    if (this.valueConstraintRef !== null) {
      mutable(controlledTermField).valueConstraintRef = this.valueConstraintRef;
      mutable(controlledTermField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(controlledTermField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(controlledTermField);
  }
}
