import { BioportalTermType } from '../../../../../types/bioportal-types/BioportalTermType';
import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermClass } from './ControlledTermClass';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlValues } from '../../../../../constants/YamlValues';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlValueConstraintsClassWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(clazz: ControlledTermClass, format: 'yaml' | 'json' = 'yaml'): JsonNode {
    const ret = JsonNode.getEmpty();
    const listed = format === 'yaml' && clazz.type.getJsonValue() === BioportalTermType.VALUE.getJsonValue();
    ret[YamlKeys.type] = format === 'yaml' ? YamlValues.Controlled.term : 'class';
    if (listed && (clazz.version !== null || clazz.sourceSystem !== null || (clazz.iri !== null && !clazz.iri.isEmpty()))) {
      throw new Error(
        'Cannot export Value at termIri ' +
          this.atomicWriter.write(clazz.uri) +
          ' with vocabulary metadata. Review its JSON type, iri, sourceSystem and version.',
      );
    }
    if (format === 'yaml') {
      ret[YamlKeys.Controlled.termIri] = this.atomicWriter.write(clazz.uri);
      ret[YamlKeys.Controlled.termLabel] = clazz.prefLabel;
    }
    const binding = this.binding(ret, format, clazz.source, listed, clazz.sourceSystem);
    this.writeIdentity(binding, clazz, format);
    if (format === 'json') {
      ret[YamlKeys.Controlled.termIri] = this.atomicWriter.write(clazz.uri);
      ret.termType = this.atomicWriter.write(clazz.type);
      ret[YamlKeys.Controlled.termLabel] = clazz.prefLabel;
    }
    // What the ontology calls the term, then what this template calls it, the second only where an
    // author has made them differ. A class read back with no display label of its own takes the
    // preferred one, so the ordinary entry stays a single key.
    if (clazz.label !== clazz.prefLabel) {
      ret[YamlKeys.Controlled.termDisplayLabel] = clazz.label;
    }
    this.writeVersion(ret, binding, clazz);
    return ret;
  }
}
