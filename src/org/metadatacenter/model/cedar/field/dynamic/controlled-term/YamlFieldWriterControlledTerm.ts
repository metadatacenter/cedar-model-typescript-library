import { actionSystem } from '../../../value-constraint/YamlVocabulary';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { ControlledTermField } from './ControlledTermField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlKeys } from '../../../constants/YamlKeys';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { NonStandardDatatype } from '../../../constants/NonStandardDatatype';

export class YamlFieldWriterControlledTerm extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override expandUINodeForYAML(field: ControlledTermField): JsonNode {
    if (field.hasValueConstraintRef()) {
      return JsonNode.getEmpty();
    }
    const ret: JsonNode = {
      [YamlKeys.datatype]: NonStandardDatatype.IRI,
    };
    // False is the default and is written as an absent key, as every field before the key was.
    if (field.valueConstraints.includeInactive) {
      ret[YamlKeys.Controlled.includeInactive] = true;
    }
    return ret;
  }

  override expandValueConstraintsNodeForYAML(vcNode: JsonNode, field: ControlledTermField, _childInfo: ChildDeploymentInfo): void {
    if (field.valueConstraints.defaultValue != null) {
      const defaultNode = {
        [YamlKeys.id]: this.atomicWriter.write(field.valueConstraints.defaultValue.termUri),
        [YamlKeys.label]: field.valueConstraints.defaultValue.rdfsLabel,
      };
      vcNode[YamlKeys.default] = defaultNode;
    }

    // A bound field names its exact revision through `constraint`, and a reader resolves its rules,
    // composed or flat, from that revision.
    if (field.hasValueConstraintRef()) {
      return;
    }
    if (field.valueConstraints.isComposed) {
      throw new Error('Composed coded rules are permitted only on a field bound to a value constraint.');
    }

    const valuesList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.ontologies.forEach((ontology) => {
      valuesList.push(this.writers.getWriterForValueConstraint(ontology).getAsJsonNode(ontology));
    });
    field.valueConstraints.classes.forEach((clazz) => {
      valuesList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    field.valueConstraints.branches.forEach((clazz) => {
      valuesList.push(this.writers.getWriterForValueConstraint(clazz).getAsJsonNode(clazz));
    });
    if (valuesList.length > 0) {
      vcNode[YamlKeys.values] = valuesList;
    }

    const actionsList: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.actions.forEach((action) => {
      const entry = this.writers.getWriterForValueConstraint(action).getAsJsonNode(action);
      const vocabulary = entry[YamlKeys.Controlled.vocabulary] as JsonNode | undefined;
      if (vocabulary) vocabulary[YamlKeys.Controlled.system] = actionSystem(action.source, field.valueConstraints);
      actionsList.push(entry);
    });
    if (actionsList.length > 0) {
      vcNode[YamlKeys.actions] = actionsList;
    }
  }
}
