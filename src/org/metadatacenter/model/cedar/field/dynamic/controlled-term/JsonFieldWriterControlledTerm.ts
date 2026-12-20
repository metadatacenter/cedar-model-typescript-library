import { JsonNode } from '../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../constants/CedarModel';
import { ControlledTermField } from './ControlledTermField';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { JsonSchema } from '../../../constants/JsonSchema';
import { JsonTemplateFieldContentDynamic } from '../../../util/serialization/JsonTemplateFieldContentDynamic';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { CedarJsonWriters } from '../../../../../io/writer/json/CedarJsonWriters';
import { CedarYamlWriters } from '../../../../../io/writer/yaml/CedarYamlWriters';
import { ValueConstraintCodedEntryCodec } from '../../../value-constraint/ValueConstraintCodedEntryCodec';

export class JsonFieldWriterControlledTerm extends JsonTemplateFieldWriterInternal {
  private yamlWriters: CedarYamlWriters | null = null;

  constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  /** Composed entries use the standalone rule keys, which the YAML entry writers produce. */
  private getYamlWriters(): CedarYamlWriters {
    if (this.yamlWriters === null) {
      this.yamlWriters = CedarYamlWriters.getStrict();
    }
    return this.yamlWriters;
  }

  override expandPropertiesNode(propertiesObject: JsonNode): void {
    propertiesObject[JsonSchema.properties] = JsonTemplateFieldContentDynamic.createPropertiesIri(
      this.behavior.includeSkosNotationForLinksAndControlled(),
    );
  }

  override expandRequiredNode(_requiredObject: JsonNode): void {
    // IRI fields omit a required array so unfilled instances can be {}.
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: ControlledTermField, childInfo: ChildDeploymentInfo): void {
    this.expandGroupedRules(vcNode, field);
    if (field.valueConstraints.isComposed) {
      this.expandComposedRules(vcNode, field);
    }

    // False is the default and is written as an absent key, as every field before the key was.
    if (field.valueConstraints.includeInactive) {
      vcNode[CedarModel.ValueConstraints.includeInactive] = true;
    }

    if (field.valueConstraints.defaultValue != null) {
      const defaultValue = JsonNode.getEmpty();
      defaultValue[JsonSchema.termUri] = this.atomicWriter.write(field.valueConstraints.defaultValue.termUri);
      defaultValue[JsonSchema.rdfsLabel] = field.valueConstraints.defaultValue.rdfsLabel;
      vcNode[CedarModel.defaultValue] = defaultValue;
    }

    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }

  /**
   * A bound field's composed projection: `values`, then `exclude` where it removes anything, each
   * reference with its resolved snapshot. The grouped arrays stay, empty, because both libraries'
   * validators recognize a controlled-term field by them.
   */
  private expandComposedRules(vcNode: JsonNode, field: ControlledTermField): void {
    if (!field.hasValueConstraintRef()) {
      throw new Error('Composed coded rules are permitted only on a field bound to a value constraint.');
    }
    const vc = field.valueConstraints;
    if (vc.ontologies.length || vc.classes.length || vc.branches.length || vc.valueSets.length || vc.actions.length) {
      throw new Error('A composed field states its rules in "values" alone, not also in the grouped arrays.');
    }
    if (vc.values.length === 0) {
      throw new Error('A composed field\'s "exclude" requires its "values".');
    }
    vcNode[CedarModel.values] = ValueConstraintCodedEntryCodec.writeEntries(vc.values, this.getYamlWriters(), 'json');
    if (vc.exclude.length > 0) {
      vcNode[CedarModel.exclude] = ValueConstraintCodedEntryCodec.writeEntries(vc.exclude, this.getYamlWriters(), 'json');
    }
  }

  private expandGroupedRules(vcNode: JsonNode, field: ControlledTermField): void {
    const ontologiesList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.ontologies.forEach((ontology) => {
      ontologiesList.push(this.writers.getWriterForValueConstraint(ontology).getAsJsonNode(ontology));
    });
    vcNode[CedarModel.ontologies] = ontologiesList;

    const valueSetList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.valueSets.forEach((clazz) => {
      valueSetList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    vcNode[CedarModel.valueSets] = valueSetList;

    const classesList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.classes.forEach((clazz) => {
      classesList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    vcNode[CedarModel.classes] = classesList;

    const branchesList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.branches.forEach((clazz) => {
      branchesList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    vcNode[CedarModel.branches] = branchesList;

    const actionsList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.actions.forEach((clazz) => {
      actionsList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    if (actionsList.length > 0) {
      vcNode[CedarModel.actions] = actionsList;
    }
  }
}
