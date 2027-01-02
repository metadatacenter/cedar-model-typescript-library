import { yamlInteger } from './YamlFieldValues';
import { YamlKeyTracking } from './YamlKeyTracking';
import { ModelCopies, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { ReservedNames } from '../../../model/cedar/ReservedNames';
import { YamlAbstractArtifactReader } from './YamlAbstractArtifactReader';
import { YamlTemplateFieldReader } from './YamlTemplateFieldReader';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { ChildDeploymentInfoElement } from '../../../model/cedar/deployment/ChildDeploymentInfoElement';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { ReaderUtil } from '../ReaderUtil';
import { YamlTemplateElementReader } from './YamlTemplateElementReader';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { isSizedStaticField } from '../../../model/cedar/field/static/SizedStaticField';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { CedarFieldType } from '../../../model/cedar/types/cedar-types/CedarFieldType';
import { AbstractContainerArtifact } from '../../../model/cedar/AbstractContainerArtifact';
import { ChildDeploymentInfoAlwaysMultipleBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoAlwaysMultipleBuilder';
import { ChildDeploymentInfoStaticBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoStaticBuilder';
import { ChildDeploymentInfoBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoBuilder';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';
import { AbstractFieldChildDeploymentInfoBuilder } from '../../../model/cedar/deployment/AbstractFieldChildDeploymentInfoBuilder';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { NullableString } from '../../../model/cedar/types/basic-types/NullableString';
import { positioned, yamlKind } from './YamlRefusals';

/** The field types whose every answer is a list, so that whether one repeats is not a setting. */
const ALWAYS_MULTIPLE_YAML_FIELD_TYPES: ReadonlySet<YamlArtifactType> = new Set([
  YamlArtifactType.CHECKBOX,
  YamlArtifactType.MULTI_SELECT_LIST,
  YamlArtifactType.ATTRIBUTE_VALUE,
]);

export abstract class YamlContainerArtifactReader extends YamlAbstractArtifactReader {
  protected fieldReader: YamlTemplateFieldReader;

  protected constructor(isCompact: boolean) {
    super(isCompact);
    // A child carries the model version in the full form and omits it in the compact one, so the
    // reader that reads the children needs the same answer as the reader of the artifact around them.
    this.fieldReader = YamlTemplateFieldReader.getForForm(isCompact);
  }

  protected abstract getElementReader(): YamlTemplateElementReader;

  protected readAndValidateChildrenInfo(
    container: AbstractContainerArtifact,
    elementSourceObject: JsonNode,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ) {
    // Children are a list. Anything else stated there was read as no children, where Java refuses it.
    if (Object.hasOwn(elementSourceObject, YamlKeys.children) && !Array.isArray(elementSourceObject[YamlKeys.children])) {
      throw new Error(`Expected a list of children at ${path.add(YamlKeys.children).toPointer()}`);
    }
    const childrenNodeList: JsonNode[] = ReaderUtil.getNodeList(elementSourceObject, YamlKeys.children);
    const names = new Set<string>();
    childrenNodeList.forEach((childNode, index) => {
      const name: unknown = Object.hasOwn(childNode, YamlKeys.key) ? childNode[YamlKeys.key] : null;
      const childPath = path.add(YamlKeys.children, typeof name === 'string' && name !== '' ? name : index);
      positioned(childPath.toPointer(), () => this.readChild(container, childNode, name, names, childPath));
    });
  }

  private readChild(
    container: AbstractContainerArtifact,
    childNode: JsonNode,
    name: unknown,
    names: Set<string>,
    childPath: JsonPath,
  ): void {
    const type = ReaderUtil.getString(childNode, YamlKeys.type);
    const yamlArtifactType = YamlArtifactType.forValue(type);
    // A child with no key cannot be deployed into a container, and dropping it silently loses a
    // field the document declared.
    if (name === null) throw new Error(`Missing required key at ${childPath.add(YamlKeys.key).toPointer()}.`);
    if (typeof name !== 'string') {
      throw new Error(`Expected a string, not ${yamlKind(name)} at ${childPath.add(YamlKeys.key).toPointer()}.`);
    }
    if (name === '') {
      throw new Error(`Expected a nonempty string at ${childPath.add(YamlKeys.key).toPointer()}.`);
    }
    if (ReservedNames.isReservedName(name)) {
      throw new Error(`Child schema uses a reserved instance property name at ${childPath.toPointer()}`);
    }
    if (names.has(name)) {
      throw new Error(`Duplicate child ${YamlKeys.key} "${name}" at ${childPath.add(YamlKeys.key).toPointer()}`);
    }
    names.add(name);
    const childDeploymentInfo = ModelDrafts.create(() => new ChildDeploymentInfo(name));
    childDeploymentInfo.atType = CedarArtifactType.forYamlArtifactType(yamlArtifactType);
    const configuration: JsonNode = ReaderUtil.getNode(childNode, YamlKeys.configuration);
    const configPath = childPath.add(YamlKeys.configuration);
    const stated = <T>(read: () => T): T => positioned(configPath.toPointer(), read);
    childDeploymentInfo.label = stated(() => ReaderUtil.getText(configuration, YamlKeys.overrideLabel));
    childDeploymentInfo.description = stated(() => ReaderUtil.getText(configuration, YamlKeys.overrideDescription));
    // A type that always holds a list states no `multiple`, and a static field has no property to
    // map, so neither key is read there and a document stating one is refused.
    childDeploymentInfo.multiInstance =
      !ALWAYS_MULTIPLE_YAML_FIELD_TYPES.has(yamlArtifactType) && stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.multiple));
    if (childDeploymentInfo.multiInstance) {
      // Both writers state the bound, so `multiple: true` carrying none is a document written
      // by hand. It means no floor, as an omitted bound does in JSON Schema and in the JSON
      // form, and the model's default says so.
      childDeploymentInfo.minItems =
        yamlInteger(configuration, YamlKeys.minItems, configPath) ?? AbstractChildDeploymentInfo.defaultMinItems;
      childDeploymentInfo.maxItems = yamlInteger(configuration, YamlKeys.maxItems, configPath);
    } else if (
      yamlArtifactType.isElement() ||
      (yamlArtifactType.isDynamicField() &&
        yamlArtifactType !== YamlArtifactType.RADIO &&
        !ALWAYS_MULTIPLE_YAML_FIELD_TYPES.has(yamlArtifactType))
    ) {
      YamlContainerArtifactReader.refuseBounds(configuration, configPath);
    }
    /*
     * A line placement is a dynamic field's, so the field branch reads it and no other branch
     * does. A document stating it for an element states something the CEDAR model has nowhere
     * to keep — an element's `_ui` admits its order, property labels and property descriptions
     * and refuses anything else — and the Java library has always read past it. Reading it into
     * the model here is what let the YAML writer put it back while the JSON writer dropped it.
     */

    if (!yamlArtifactType.isStaticField()) {
      childDeploymentInfo.iri = stated(() => {
        YamlContainerArtifactReader.refuseEmptyUri(configuration, YamlKeys.propertyIri);
        return ReaderUtil.getStandaloneIri(configuration, YamlKeys.propertyIri);
      });
    }

    if (yamlArtifactType.isField()) {
      // What a field's parent says of it. An element keeps none of these, as in Java's reader.
      const cedarFieldType: CedarFieldType = CedarFieldType.forYamlArtifactType(yamlArtifactType);
      if (childDeploymentInfo.multiInstance && (cedarFieldType.isStaticField || yamlArtifactType === YamlArtifactType.RADIO))
        throw new Error('Radio and static fields cannot repeat at ' + configPath.toPointer());
      if (
        !this.isCompact &&
        !cedarFieldType.isStaticField &&
        yamlArtifactType !== YamlArtifactType.ATTRIBUTE_VALUE &&
        childDeploymentInfo.iri === null
      ) {
        throw new Error(`Missing ${YamlKeys.propertyIri} for child field "${name}" at ${childPath.toPointer()}`);
      }
      if (cedarFieldType.recordsRequirement) {
        childDeploymentInfo.requiredValue = stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.required));
        childDeploymentInfo.recommendedValue = stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.recommended));
      }
      childDeploymentInfo.hidden = stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.hidden));
      // Value recommendation is a text field's, a controlled-term field's included.
      if (yamlArtifactType === YamlArtifactType.TEXTFIELD || yamlArtifactType === YamlArtifactType.CONTROLLED_TERM) {
        childDeploymentInfo.valueRecommendationEnabled = stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.valueRecommendation));
      }
      childDeploymentInfo.uiInputType = cedarFieldType.getUiInputType();

      const fieldReadingResult = this.fieldReader.readFromObject(childNode, childDeploymentInfo, childPath);

      // A child's display size is written by its parent, into `configuration`, so it is read back
      // from there. The field readers take it from the field's own keys, which is where a field
      // written standalone carries it.
      let field = fieldReadingResult.field;
      if (isSizedStaticField(field)) {
        field = ModelCopies.withChanges(field, {
          width: yamlInteger(configuration, YamlKeys.width, configPath),
          height: yamlInteger(configuration, YamlKeys.height, configPath),
        });
      }

      // The container's entry for this child, restored where the document leaves it out.
      childDeploymentInfo.label = YamlContainerArtifactReader.entryFor(childDeploymentInfo.label, field.schema_name);
      childDeploymentInfo.description = YamlContainerArtifactReader.entryFor(childDeploymentInfo.description, field.schema_description);

      const finalChildInfoBuilder = field
        .createDeploymentBuilder(childDeploymentInfo.name)
        .withLabel(childDeploymentInfo.label)
        .withDescription(childDeploymentInfo.description);
      if (finalChildInfoBuilder instanceof ChildDeploymentInfoStaticBuilder) {
        finalChildInfoBuilder.withHidden(childDeploymentInfo.hidden);
      }

      if (childDeploymentInfo.atType === CedarArtifactType.TEMPLATE_FIELD) {
        const finalChildInfoBuilder2: AbstractFieldChildDeploymentInfoBuilder =
          finalChildInfoBuilder as AbstractFieldChildDeploymentInfoBuilder;
        finalChildInfoBuilder2
          .withHidden(childDeploymentInfo.hidden)
          .withIri(childDeploymentInfo.iri)
          .withContinuePreviousLine(stated(() => ReaderUtil.getBoolean(configuration, YamlKeys.continuePreviousLine)))
          .withRecommendedValue(childDeploymentInfo.recommendedValue)
          .withRequiredValue(childDeploymentInfo.requiredValue)
          .withValueRecommendationEnabled(childDeploymentInfo.valueRecommendationEnabled);
        if (finalChildInfoBuilder2 instanceof ChildDeploymentInfoBuilder) {
          finalChildInfoBuilder2
            .withMultiInstance(childDeploymentInfo.multiInstance)
            .withMinItems(childDeploymentInfo.minItems)
            .withMaxItems(childDeploymentInfo.maxItems);
        }
      }
      if (finalChildInfoBuilder instanceof ChildDeploymentInfoAlwaysMultipleBuilder) {
        finalChildInfoBuilder
          .withMinItems(yamlInteger(configuration, YamlKeys.minItems, configPath))
          .withMaxItems(yamlInteger(configuration, YamlKeys.maxItems, configPath));
      }
      const finalChildInfo = finalChildInfoBuilder.build();
      container.addChild(field, finalChildInfo);
    } else if (yamlArtifactType.isElement()) {
      if (!this.isCompact && childDeploymentInfo.iri === null) {
        throw new Error(`Missing ${YamlKeys.propertyIri} for child element "${name}" at ${childPath.toPointer()}`);
      }
      const elementReadingResult = this.getElementReader().readFromObject(childNode, childDeploymentInfo, childPath);
      const elementChildInfo: ChildDeploymentInfoElement = elementReadingResult.element
        .createDeploymentBuilder(name)
        .withLabel(YamlContainerArtifactReader.entryFor(childDeploymentInfo.label, elementReadingResult.element.schema_name))
        .withDescription(
          YamlContainerArtifactReader.entryFor(childDeploymentInfo.description, elementReadingResult.element.schema_description),
        )
        .withIri(childDeploymentInfo.iri)
        .withMultiInstance(childDeploymentInfo.multiInstance)
        .withMinItems(childDeploymentInfo.minItems)
        .withMaxItems(childDeploymentInfo.maxItems)
        .build();
      container.addChild(elementReadingResult.element, elementChildInfo);
    } else {
      // A child whose type this library does not know used to be skipped, leaving a container
      // that read successfully with a child missing. The Java library refuses it.
      throw new Error(
        type === null
          ? `Missing required key at ${childPath.add(YamlKeys.type).toPointer()}.`
          : `Unknown child type "${type}" at ${childPath.add(YamlKeys.type).toPointer()}`,
      );
    }
  }

  /** Refuse a bound on a child that could repeat and does not. */
  private static refuseBounds(configuration: JsonNode, path: JsonPath): void {
    for (const bound of [YamlKeys.minItems, YamlKeys.maxItems]) {
      if (YamlKeyTracking.hasExtension(configuration, bound)) {
        throw new Error(
          `Only a child that repeats takes ${bound}; a repeating child states ${YamlKeys.multiple}: true at ${path.add(bound).toPointer()}.`,
        );
      }
    }
  }

  /**
   * What the container says about a child, given what the document states and what the child says
   * about itself.
   *
   * A container carries a label and a description for each of its children, and YAML writes one
   * only where it differs from the child's own, since an `overrideLabel` repeating the child's name
   * would state that name twice. Reading the absence as though the container had said nothing loses
   * the entry rather than the repetition, and a template written as YAML and read back came out as
   * JSON with a thinner `_ui` than the JSON it was made from. So the child's own value stands in
   * wherever the document overrides nothing, which is what the Java library's YAML reader does, and
   * what makes the two return the same model from the same document.
   */
  private static entryFor(override: NullableString, own: NullableString): NullableString {
    return override !== null ? override : own;
  }
}
