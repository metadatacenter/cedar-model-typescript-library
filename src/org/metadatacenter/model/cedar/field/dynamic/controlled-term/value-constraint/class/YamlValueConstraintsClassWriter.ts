import { BioportalTermType } from '../../../../../types/bioportal-types/BioportalTermType';
import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermClass } from './ControlledTermClass';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlValues } from '../../../../../constants/YamlValues';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { CedarYamlWriters } from '../../../../../../../io/writer/yaml/CedarYamlWriters';

export class YamlValueConstraintsClassWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: CedarYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(clazz: ControlledTermClass, format: 'yaml' | 'json' = 'yaml'): JsonNode {
    const ret = JsonNode.getEmpty();
    if (format === 'yaml') BioportalTermType.assertYamlSource(clazz.source, clazz.type);
    ret[YamlKeys.type] = format === 'yaml' ? YamlValues.Controlled.term : 'class';
    this.writeSourceSystem(ret, clazz);
    ret[YamlKeys.Controlled.sourceAcronym] = clazz.source;
    this.writeSourceIri(ret, clazz);
    ret[YamlKeys.Controlled.termIri] = this.atomicWriter.write(clazz.uri);
    if (format === 'json') ret.termType = this.atomicWriter.write(clazz.type);
    ret[YamlKeys.Controlled.termLabel] = clazz.prefLabel;
    // What the ontology calls the term, then what this template calls it, the second only where an
    // author has made them differ. A class read back with no display label of its own takes the
    // preferred one, so the ordinary entry stays a single key.
    if (clazz.label !== clazz.prefLabel) {
      ret[YamlKeys.Controlled.termDisplayLabel] = clazz.label;
    }
    this.writeVersion(ret, clazz, format);
    return ret;
  }
}
