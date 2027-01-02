import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonTemplateFieldContentDynamic } from '../../../util/serialization/JsonTemplateFieldContentDynamic';
import { JsonSchema } from '../../../constants/JsonSchema';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { CedarModel } from '../../../constants/CedarModel';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ExtNihGrantIdField } from './ExtNihGrantIdField';

export class JsonFieldWriterExtNihGrantId extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: ExtNihGrantIdField, childInfo: ChildDeploymentInfo): void {
    DefaultValueSerialization.writeIri(vcNode, CedarModel.defaultValue, field.valueConstraints.defaultValue);
    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }

  override expandPropertiesNode(propertiesObject: JsonNode): void {
    propertiesObject[JsonSchema.properties] = JsonTemplateFieldContentDynamic.createPropertiesIri(
      this.behavior.includeSkosNotationForLinksAndControlled(),
    );
  }

  override expandRequiredNode(_requiredObject: JsonNode): void {
    // IRI fields omit a required array so unfilled instances can be {}.
  }
}
