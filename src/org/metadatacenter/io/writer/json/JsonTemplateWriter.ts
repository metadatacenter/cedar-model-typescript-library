import { stringifySchema } from './stringifySchema';
import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { Template } from '../../../model/cedar/template/Template';
import { ReaderUtil } from '../../reader/ReaderUtil';
import { JsonTemplateContent } from '../../../model/cedar/util/serialization/JsonTemplateContent';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JavascriptType } from '../../../model/cedar/types/wrapped-types/JavascriptType';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { ArtifactSchema } from '../../../model/cedar/types/wrapped-types/ArtifactSchema';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { JsonAbstractContainerArtifactWriter } from './JsonAbstractContainerArtifactWriter';
import { CedarJsonWriters } from './CedarJsonWriters';

export class JsonTemplateWriter extends JsonAbstractContainerArtifactWriter {
  private constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  public static getFor(behavior: JsonWriterBehavior, writers: CedarJsonWriters): JsonTemplateWriter {
    return new JsonTemplateWriter(behavior, writers);
  }

  private buildProperties(template: Template): JsonNode {
    const properties = ReaderUtil.deepClone(JsonTemplateContent.PROPERTIES_PARTIAL);

    // Include the IRI mapping. The context may require exactly the terms it declares: a child with
    // no property IRI has no term yet, so the repository will add both when it assigns the IRI.
    const childIriMap = template.getChildrenInfo().getIRIMap();
    properties[JsonSchema.atContext][JsonSchema.properties] = this.mergeChildIriMappings(
      properties[JsonSchema.atContext][JsonSchema.properties],
      childIriMap,
    );

    const requiredChildren: string[] = template.getChildrenInfo().getChildNamesWithIri();

    properties[JsonSchema.atContext][JsonSchema.required] = [
      ...new Set([...properties[JsonSchema.atContext][JsonSchema.required], ...requiredChildren]),
    ];

    if (template.getChildrenInfo().hasAttributeValue()) {
      properties[JsonSchema.atContext][TemplateProperty.additionalProperties] =
        JsonTemplateFieldContentDynamic.createAdditionalPropertiesAttributeValueInside();
    }

    const extendedProperties = {
      ...properties,
      ...this.getChildMapAsJson(template),
    };

    this.expandInstanceTypeSpecification(template, extendedProperties);

    return extendedProperties;
  }

  public getAsJsonString(template: Template, indent: number = 2): string {
    return stringifySchema(this.getAsJsonNode(template), indent);
  }

  public getAsJsonNode(template: Template): JsonNode {
    const extendedProperties: JsonNode = this.buildProperties(template);

    const templateUI: JsonNode = {
      [CedarModel.order]: template.getChildrenInfo().getChildrenNames(),
      [CedarModel.propertyLabels]: template.getChildrenInfo().getPropertyLabelMap(template),
      [CedarModel.propertyDescriptions]: template.getChildrenInfo().getPropertyDescriptionMap(template),
    };
    if (this.behavior.outputPages()) {
      templateUI[CedarModel.pages] = [];
    }

    if (template.header !== null) {
      templateUI[CedarModel.header] = template.header;
    }
    if (template.footer !== null) {
      templateUI[CedarModel.footer] = template.footer;
    }

    const rendering = template.extensions.applyJson({
      [JsonSchema.atId]: this.atomicWriter.write(template.at_id),
      [JsonSchema.atType]: this.atomicWriter.write(CedarArtifactType.TEMPLATE),
      [JsonSchema.atContext]: this.macroContext(template),
      [CedarModel.type]: this.atomicWriter.write(JavascriptType.OBJECT),
      [TemplateProperty.title]: template.title,
      [TemplateProperty.description]: template.description,
      [CedarModel.ui]: templateUI,
      [JsonSchema.properties]: extendedProperties,
      [JsonSchema.required]: [...JsonTemplateContent.REQUIRED_PARTIAL, ...template.getChildrenInfo().getChildrenNamesForRequired()],
      [TemplateProperty.additionalProperties]: this.atomicWriter.write(template.getAdditionalProperties()),
      ...this.macroAnnotations(template),
      ...this.macroSchemaNameAndDescription(template),
      ...this.macroProvenance(template, this.atomicWriter),
      ...this.macroStatusAndVersion(template, this.atomicWriter),
      ...this.macroPreviousVersion(template),
      ...this.macroDerivedFrom(template),
      // The model version names the model the rendering conforms to, so it is the writer's to state
      // and not the document's to carry forward. Templates with bound descendants emit 1.7.0;
      // ordinary templates keep 1.6.0.
      [JsonSchema.schemaVersion]: this.atomicWriter.write(
        template.requiresExtendedModelVersion() ? SchemaVersion.EXTENDED : SchemaVersion.CURRENT,
      ),
      ...this.macroSchemaIdentifier(template),
      [CedarModel.schema]: this.atomicWriter.write(ArtifactSchema.CURRENT),
    });
    return this.nestAnnotations(rendering, template);
  }
}
