import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonArtifactShape } from './JsonArtifactShape';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { applySchemaReaderDefaults } from '../SchemaReaderDefaults';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { ReaderUtil } from '../ReaderUtil';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonTemplateContent } from '../../../model/cedar/util/serialization/JsonTemplateContent';
import { JsonObjectComparator } from '../../../model/cedar/util/compare/JsonObjectComparator';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonTemplateReaderResult } from './JsonTemplateReaderResult';
import { ContainerArtifactChildrenInfo } from '../../../model/cedar/deployment/ContainerArtifactChildrenInfo';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { JsonTemplateElementReader } from './JsonTemplateElementReader';
import { JsonContainerArtifactReader } from './JsonContainerArtifactReader';
import { Template } from '../../../model/cedar/template/Template';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';

export class JsonTemplateReader extends JsonContainerArtifactReader {
  private readonly elementReader: JsonTemplateElementReader;
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.TEMPLATE;

  private constructor(behavior: JsonReaderBehavior) {
    super(behavior);
    this.elementReader = JsonTemplateElementReader.getForBehavior(behavior);
  }

  public static getStrict(): JsonTemplateReader {
    return new JsonTemplateReader(JsonReaderBehavior.STRICT);
  }

  public static getFebruary2024(): JsonTemplateReader {
    return new JsonTemplateReader(JsonReaderBehavior.FEBRUARY_2024);
  }

  public static getForBehavior(behavior: JsonReaderBehavior): JsonTemplateReader {
    return new JsonTemplateReader(behavior);
  }

  protected override getElementReader(): JsonTemplateElementReader {
    return this.elementReader;
  }

  protected override includeInIRIMapping(childInfo: ChildDeploymentInfo): boolean {
    return childInfo.atType !== CedarArtifactType.STATIC_TEMPLATE_FIELD;
  }

  public readFromString(templateSourceString: string): JsonTemplateReaderResult {
    const templateObject = JsonSourcePolicy.parse(templateSourceString);
    return this.readFromObject(templateObject);
  }

  public readFromObject(templateSourceObject: JsonNode, topPath: JsonPath = new JsonPath()): JsonTemplateReaderResult {
    JsonArtifactShape.assertDeclaredKind(templateSourceObject, topPath, 'template', this.lenient);
    JsonArtifactShape.assertMemberShapes(templateSourceObject, topPath, 'container');
    JsonArtifactShape.assertJsonSchemaUri(templateSourceObject, topPath, true, this.lenient);
    JsonArtifactShape.assertObjectType(templateSourceObject, topPath, this.lenient);
    JsonArtifactShape.assertModelVersion(templateSourceObject, topPath, this.lenient);
    const parsingResult: JsonArtifactParsingResult = new JsonArtifactParsingResult();
    const template = ModelDrafts.create(() => Template.buildEmptyWithNullValues());

    ReaderUtil.getArtifactIdentifier(templateSourceObject, JsonSchema.atId, this.lenient);
    if (!this.lenient) this.assertTitleNameAndDescription(templateSourceObject, topPath);
    this.readNonReportableAttributes(template, templateSourceObject);
    applySchemaReaderDefaults(template, templateSourceObject, topPath, 'json');
    this.readReportableAttributes(template, templateSourceObject, parsingResult, topPath);
    this.readAnnotations(template, templateSourceObject, topPath);
    this.readInstanceTypeSpecification(template, templateSourceObject, parsingResult);
    this.readAndValidateChildrenInfo(template, templateSourceObject, parsingResult, topPath);
    JsonArtifactShape.assertBindingVersion(templateSourceObject, topPath, template.requiresExtendedModelVersion(), this.lenient);

    return new JsonTemplateReaderResult(template, parsingResult, templateSourceObject);
  }

  protected readNonReportableAttributes(template: Template, templateSourceObject: JsonNode) {
    super.readNonReportableAttributes(template, templateSourceObject);
    const templateUI: JsonNode = ReaderUtil.getNode(templateSourceObject, CedarModel.ui);
    if (templateUI !== null) {
      mutable(template).header = ReaderUtil.getText(templateUI, CedarModel.header);
      mutable(template).footer = ReaderUtil.getText(templateUI, CedarModel.footer);
    }
  }

  private readAndValidateChildrenInfo(
    template: Template,
    templateSourceObject: JsonNode,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    const templateRequired: Array<string> = ReaderUtil.getStringList(templateSourceObject, JsonSchema.required);
    const templateProperties: JsonNode = ReaderUtil.getNode(templateSourceObject, JsonSchema.properties);

    const templateRequiredMap: Map<string, boolean> = this.generateAndValidateRequiredMap(
      templateRequired,
      JsonTemplateContent.REQUIRED_PARTIAL,
      parsingResult,
      path,
    );

    const candidateChildrenInfo: ContainerArtifactChildrenInfo = this.getCandidateChildrenInfo(
      templateProperties,
      JsonTemplateContent.PROPERTIES_PARTIAL_KEY_MAP,
      parsingResult,
      path,
    );

    this.checkRequiredBothWays(
      candidateChildrenInfo,
      templateRequiredMap,
      templateRequired,
      JsonTemplateContent.REQUIRED_PARTIAL_KEY_MAP,
      parsingResult,
      path,
    );

    const templateUI: JsonNode = ReaderUtil.getNode(templateSourceObject, CedarModel.ui);
    this.extractUIPreferredLabelsAndDescriptions(templateUI, candidateChildrenInfo, parsingResult, path);

    this.extractIRIMappings(templateProperties, candidateChildrenInfo, parsingResult, path);

    const templateUIOrder = ReaderUtil.getStringList(templateUI, CedarModel.order);
    const finalChildrenInfo = this.finalizeChildInfo(templateUIOrder, candidateChildrenInfo, parsingResult, path);

    this.validatePropertiesVsOrder(candidateChildrenInfo, templateUIOrder, parsingResult, path);

    this.validateProperties(finalChildrenInfo, templateProperties, template, parsingResult, path);

    this.parseChildren(finalChildrenInfo, templateProperties, template, parsingResult, path);
  }

  private validateProperties(
    childrenInfo: ContainerArtifactChildrenInfo,
    templateProperties: JsonNode,
    _template: Template,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Validate properties
    // 'properties' should have extra entry for Fields/Elements as definition
    // 'properties/context/properties' should have extra entry for Fields/Elements as IRI mappings
    // all other content should match verbatim
    // If there are attribute-value children, /properties/@context/additionalProperties/ is written as
    //  {
    //    "type": "string",
    //    "format": "uri"
    //  },
    let blueprint: JsonNode = ReaderUtil.deepClone(JsonTemplateContent.PROPERTIES_PARTIAL);
    if (childrenInfo.hasAttributeValue()) {
      blueprint = ReaderUtil.deepClone(JsonTemplateContent.PROPERTIES_PARTIAL) as JsonNode;
      const atContext: JsonNode = blueprint[JsonSchema.atContext] as JsonNode;
      atContext[TemplateProperty.additionalProperties] =
        JsonTemplateFieldContentDynamic.ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_INSIDE;
    }
    if (!ReaderUtil.states(templateProperties, CedarModel.annotations)) delete blueprint[CedarModel.annotations];
    const sourceContextProperties = ReaderUtil.getNode(ReaderUtil.getNode(templateProperties, JsonSchema.atContext), JsonSchema.properties);
    // Before term schemas were closed, writers omitted both keywords. The instance validator
    // still checks the exact term definitions, even against a template written by those versions.
    const terms = ReaderUtil.getNode(ReaderUtil.getNode(blueprint, JsonSchema.atContext), JsonSchema.properties);
    for (const [name, term] of Object.entries(terms) as [string, JsonNode][]) {
      if (term.type !== 'object') continue;
      const declared = ReaderUtil.getNode(sourceContextProperties, name);
      if (declared && !Object.hasOwn(declared, 'required') && !Object.hasOwn(declared, 'additionalProperties')) {
        delete term.required;
        delete term.additionalProperties;
      }
    }
    if (!ReaderUtil.states(sourceContextProperties, CedarModel.annotations)) {
      delete ReaderUtil.getNode(ReaderUtil.getNode(blueprint, JsonSchema.atContext), JsonSchema.properties)[CedarModel.annotations];
    }
    this.acceptAllowedContextAdditionalProperties(blueprint, templateProperties, parsingResult, path);
    JsonObjectComparator.compareToLeft(parsingResult, blueprint, templateProperties, path.add(JsonSchema.properties), this.behavior);
  }
}
