import { DEFAULT_LIST_SOURCE, yamlSystem } from '../../../../value-constraint/YamlVocabulary';
import { JsonNode } from '../../../../types/basic-types/JsonNode';
import { ControlledTermAbstractValueConstraint } from './ControlledTermAbstractValueConstraint';
import { YamlValueConstraintsWriter } from '../../../YamlValueConstraintsWriter';
import { YamlKeys } from '../../../../constants/YamlKeys';

export abstract class AbstractYamlControlledTermValueConstraintWriter extends YamlValueConstraintsWriter {
  abstract getAsJsonNode(ontology: ControlledTermAbstractValueConstraint, format?: 'yaml' | 'json'): JsonNode;

  protected binding(entry: JsonNode, format: 'yaml' | 'json', source: string, listed = false, system: string | null = null): JsonNode {
    if (format === 'json') {
      if (system !== null) entry[YamlKeys.Controlled.sourceSystem] = system;
      entry[YamlKeys.Controlled.sourceAcronym] = source;
      return entry;
    }
    if (listed) {
      if (source !== DEFAULT_LIST_SOURCE) entry[YamlKeys.Controlled.source] = source;
      return entry;
    }
    const vocabulary = JsonNode.getEmpty();
    vocabulary[YamlKeys.Controlled.acronym] = source;
    vocabulary[YamlKeys.Controlled.system] = yamlSystem(system);
    entry[YamlKeys.Controlled.vocabulary] = vocabulary;
    return vocabulary;
  }

  protected writeIdentity(binding: JsonNode, constraint: ControlledTermAbstractValueConstraint, format: 'yaml' | 'json'): void {
    if (constraint.iri !== null && !constraint.iri.isEmpty()) {
      binding[format === 'yaml' ? YamlKeys.iri : YamlKeys.Controlled.sourceIri] = this.atomicWriter.write(constraint.iri);
    }
  }

  /** Write the optional pin and links after the constraint identity. */
  protected writeVersion(entry: JsonNode, binding: JsonNode, constraint: ControlledTermAbstractValueConstraint): void {
    const version = constraint.version;
    if (version !== null) {
      const rendering = JsonNode.getEmpty();
      rendering[YamlKeys.Controlled.versionId] = version.id;
      if (version.effectiveDate !== null) {
        rendering[YamlKeys.Controlled.versionEffectiveDate] = version.effectiveDate;
      }
      if (version.declaredVersion !== null) {
        rendering[YamlKeys.Controlled.versionDeclaredVersion] = version.declaredVersion;
      }
      binding[YamlKeys.version] = rendering;
    }
    if (constraint.links !== null) entry[YamlKeys.Controlled.links] = { ...constraint.links };
  }
}
