import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonArtifactShape } from './JsonArtifactShape';
import { ReservedNames } from '../../../model/cedar/ReservedNames';
import { SchemaArtifactKind } from '../../../model/cedar/AbstractSchemaArtifact';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonAbstractSchemaArtifactReader } from './JsonAbstractSchemaArtifactReader';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { ContainerArtifactChildrenInfo } from '../../../model/cedar/deployment/ContainerArtifactChildrenInfo';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { StoredValueRequirements } from '../../../model/cedar/StoredValueRequirements';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { UiInputType } from '../../../model/cedar/types/wrapped-types/UiInputType';
import { ComparisonError } from '../../../model/cedar/util/compare/ComparisonError';
import { ComparisonErrorType } from '../../../model/cedar/util/compare/ComparisonErrorType';
import { JsonObjectComparator } from '../../../model/cedar/util/compare/JsonObjectComparator';
import { JavascriptType } from '../../../model/cedar/types/wrapped-types/JavascriptType';
import { ArtifactSchema } from '../../../model/cedar/types/wrapped-types/ArtifactSchema';
import { AbstractContainerArtifact } from '../../../model/cedar/AbstractContainerArtifact';
import { JsonTemplateElementReader } from './JsonTemplateElementReader';
import { JsonContainerArtifactContent } from '../../../model/cedar/util/serialization/JsonContainerArtifactContent';
import { AbstractDynamicChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractDynamicChildDeploymentInfo';
import { ChildDeploymentInfoBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoBuilder';
import { ChildDeploymentInfoElementBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoElementBuilder';
import { ChildDeploymentInfoAlwaysMultipleBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoAlwaysMultipleBuilder';
import { ChildDeploymentInfoStaticBuilder } from '../../../model/cedar/deployment/ChildDeploymentInfoStaticBuilder';
import { AbstractFieldChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractFieldChildDeploymentInfo';
import { AbstractFieldChildDeploymentInfoBuilder } from '../../../model/cedar/deployment/AbstractFieldChildDeploymentInfoBuilder';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { JsonTemplateFieldReaderInternal } from './JsonTemplateFieldReaderInternal';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';

const childSchemaTypes = new Set([
  CedarArtifactType.TEMPLATE.getValue(),
  CedarArtifactType.TEMPLATE_ELEMENT.getValue(),
  CedarArtifactType.TEMPLATE_FIELD.getValue(),
  CedarArtifactType.STATIC_TEMPLATE_FIELD.getValue(),
]);

export abstract class JsonContainerArtifactReader extends JsonAbstractSchemaArtifactReader {
  protected artifactTypeWord(): SchemaArtifactKind {
    return this.knownArtifactType === CedarArtifactType.TEMPLATE ? 'template' : 'element';
  }

  protected fieldReader: JsonTemplateFieldReaderInternal;

  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
    this.fieldReader = JsonTemplateFieldReaderInternal.getForBehavior(behavior);
  }

  protected abstract getElementReader(): JsonTemplateElementReader;

  protected abstract includeInIRIMapping(childInfo: AbstractChildDeploymentInfo): boolean;

  protected readAndStoreCandidateChildInfo(
    childDefinitionNode: JsonNode,
    childCandidateName: string,
    parsingResult: JsonArtifactParsingResult,
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    path: JsonPath,
  ): ChildDeploymentInfo | null {
    // An instance property's declaration is not a child, and a compatibility reader still leaves out a
    // child that declares no type. Each is reported and left out, as before.
    const passedOver =
      ReservedNames.isReservedName(childCandidateName) ||
      JsonArtifactShape.isTolerated(childDefinitionNode, JsonSchema.atType, this.lenient);
    if (passedOver && CedarArtifactType.forValue(ReaderUtil.getString(childDefinitionNode, JsonSchema.atType)) === CedarArtifactType.NULL) {
      this.reportBlueprintDifference(
        parsingResult,
        new ComparisonError('jtr09', ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(childCandidateName, JsonSchema.atType)),
      );
      return null;
    }
    // A child whose type is not a schema artifact's was left out of the container, where Java refuses
    // the container, and so does this.
    const atType: CedarArtifactType = JsonArtifactShape.childType(childDefinitionNode, path);
    const childInfo: ChildDeploymentInfo = ModelDrafts.create(() => new ChildDeploymentInfo(childCandidateName));
    childInfo.atType = atType;
    const uiNode: JsonNode = ReaderUtil.getNode(childDefinitionNode, CedarModel.ui);
    childInfo.uiInputType = UiInputType.forValue(ReaderUtil.getString(uiNode, CedarModel.inputType));
    // Read `hidden` here rather than leaving it to the per-type field
    // readers. They cover the dynamic fields and nothing else, so a hidden
    // element or a hidden static field came back visible.
    childInfo.hidden = ReaderUtil.getBoolean(uiNode, CedarModel.Ui.hidden);
    candidateChildrenInfo.add(childInfo);
    return childInfo;
  }

  protected readReportableAttributes(
    container: AbstractContainerArtifact,
    elementSourceObject: JsonNode,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Read and validate, but do not store top level @type. A type given as a list of one is that type,
    // as in Java.
    JsonObjectComparator.comparePrimitive(
      parsingResult,
      this.knownArtifactType.getValue(),
      JsonArtifactShape.declaredTypeOrNull(elementSourceObject, path).getValue(),
      path.add(JsonSchema.atType),
    );

    // Read and validate, but do not store top level @context
    const topContextNode: JsonNode = ReaderUtil.getNode(elementSourceObject, JsonSchema.atContext);

    const blueprintAtContext: JsonNode = JsonContainerArtifactContent.CONTEXT_VERBATIM;

    JsonObjectComparator.compareBothWays(parsingResult, blueprintAtContext, topContextNode, path.add(JsonSchema.atContext), this.behavior, [
      JsonSchema.atLanguage,
      ...JsonArtifactShape.annotationNesting(topContextNode, path),
    ]);

    // Read and validate, but do not store top level type
    JsonObjectComparator.comparePrimitive(
      parsingResult,
      JavascriptType.OBJECT.getValue(),
      ReaderUtil.getString(elementSourceObject, CedarModel.type),
      path.add(CedarModel.type),
    );

    // Read and validate, but do not store top level $schema
    JsonObjectComparator.comparePrimitive(
      parsingResult,
      ArtifactSchema.CURRENT.getValue(),
      ReaderUtil.getString(elementSourceObject, CedarModel.schema),
      path.add(CedarModel.schema),
    );

    mutable(container).language = Language.forValue(ReaderUtil.getSchemaLanguage(topContextNode, path));
    // This library's JSON writer used to put a container's language in the schema of its instances'
    // context under `properties`, where the meta-schema refuses it, so no server holds one there. A
    // draft written before the writer was corrected still may. Reading it from there keeps the
    // language the author set, and the next write puts it where it belongs.
    if (container.language === Language.NULL) {
      const instanceContext: JsonNode = ReaderUtil.getNode(
        ReaderUtil.getNode(elementSourceObject, JsonSchema.properties),
        JsonSchema.atContext,
      );
      mutable(container).language = Language.forValue(ReaderUtil.getContextText(instanceContext, JsonSchema.atLanguage));
    }
  }

  protected parseChildren(
    finalChildrenInfo: ContainerArtifactChildrenInfo,
    containerProperties: JsonNode,
    container: AbstractContainerArtifact,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    for (const childInfo of finalChildrenInfo.children) {
      let childDefinition: JsonNode = ReaderUtil.getNode(containerProperties, childInfo.name);
      let childPath: JsonPath = path.add(JsonSchema.properties, childInfo.name);
      if (childInfo.isMultiInAnyWay()) {
        childDefinition = ReaderUtil.getNode(childDefinition, JsonSchema.items);
        childPath = childPath.add(JsonSchema.items);
      }
      if (childInfo.atType === CedarArtifactType.STATIC_TEMPLATE_FIELD) {
        const cedarFieldReaderResult = this.fieldReader.readFromObjectInternal(childDefinition, childInfo, childPath);
        const finalChildInfoBuilder = cedarFieldReaderResult.field
          .createDeploymentBuilder(childInfo.name)
          .withLabel(childInfo.label)
          .withDescription(childInfo.description) as ChildDeploymentInfoStaticBuilder;
        finalChildInfoBuilder.withHidden(childInfo.hidden);
        const finalChildInfo = finalChildInfoBuilder.build();
        container.addChild(cedarFieldReaderResult.field, finalChildInfo);
        parsingResult.merge(cedarFieldReaderResult.parsingResult);
      } else if (childInfo.atType === CedarArtifactType.TEMPLATE_FIELD) {
        const cedarFieldReaderResult = this.fieldReader.readFromObjectInternal(childDefinition, childInfo, childPath);
        const finalChildInfoBuilder: AbstractFieldChildDeploymentInfoBuilder = cedarFieldReaderResult.field.createDeploymentBuilder(
          childInfo.name,
        ) as AbstractFieldChildDeploymentInfoBuilder;
        const dynaChildInfo: AbstractDynamicChildDeploymentInfo = childInfo as AbstractDynamicChildDeploymentInfo;
        finalChildInfoBuilder.withIri(dynaChildInfo.iri).withLabel(childInfo.label).withDescription(childInfo.description);
        if (childInfo instanceof AbstractFieldChildDeploymentInfo) {
          finalChildInfoBuilder
            .withHidden(childInfo.hidden)
            .withRequiredValue(childInfo.requiredValue)
            .withRecommendedValue(childInfo.recommendedValue)
            .withContinuePreviousLine(childInfo.continuePreviousLine);
        }
        if (finalChildInfoBuilder instanceof ChildDeploymentInfoBuilder && childInfo instanceof ChildDeploymentInfo) {
          finalChildInfoBuilder
            .withMultiInstance(childInfo.multiInstance)
            .withMinItems(childInfo.minItems)
            .withMaxItems(childInfo.maxItems);
        } else if (finalChildInfoBuilder instanceof ChildDeploymentInfoAlwaysMultipleBuilder) {
          // Always-multiple children have no multiInstance flag to set — they
          // are multiple by definition — but a template may still state the
          // bounds, and those have to reach the deployment info.
          finalChildInfoBuilder.withMinItems(dynaChildInfo.minItems).withMaxItems(dynaChildInfo.maxItems);
        }
        const finalChildInfo = finalChildInfoBuilder.build();
        container.addChild(cedarFieldReaderResult.field, finalChildInfo);
        // Each entry is read as the server's validator reads it, a non-string entry included.
        StoredValueRequirements.record(
          container,
          childInfo.name,
          StoredValueRequirements.requiredNames(childDefinition[JsonSchema.required]),
        );
        parsingResult.merge(cedarFieldReaderResult.parsingResult);
      } else if (childInfo.atType === CedarArtifactType.TEMPLATE_ELEMENT) {
        const cedarElementReaderResult = this.getElementReader().readFromObject(childDefinition, childPath);
        /*
         * The candidate the parent's own keys produced is a field's deployment info, since that is
         * what most children are. An element's is a different type — one with no line placement on
         * it — so what the parent said about this child is carried across into one here, the way a
         * field child is rebuilt through its own deployment builder above.
         */
        const finalChildInfoBuilder: ChildDeploymentInfoElementBuilder = cedarElementReaderResult.element
          .createDeploymentBuilder(childInfo.name)
          .withLabel(childInfo.label)
          .withDescription(childInfo.description);
        if (childInfo instanceof AbstractDynamicChildDeploymentInfo) {
          finalChildInfoBuilder.withIri(childInfo.iri);
        }
        if (childInfo instanceof ChildDeploymentInfo) {
          finalChildInfoBuilder
            .withMultiInstance(childInfo.multiInstance)
            .withMinItems(childInfo.minItems)
            .withMaxItems(childInfo.maxItems);
        }
        container.addChild(cedarElementReaderResult.element, finalChildInfoBuilder.build());
        parsingResult.merge(cedarElementReaderResult.parsingResult);
      }
    }
  }

  protected validatePropertiesVsOrder(
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    containerUIOrder: string[],
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Children present in the 'properties' but not in the 'order' will also result in error
    for (const childInfo of candidateChildrenInfo.children) {
      if (!containerUIOrder.includes(childInfo.name)) {
        this.reportBlueprintDifference(
          parsingResult,
          new ComparisonError(
            'jtr08',
            ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT,
            path.add(CedarModel.ui, CedarModel.order),
            childInfo.name,
            null,
          ),
        );
      }
    }
  }

  protected finalizeChildInfo(
    elementUIOrder: string[],
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): ContainerArtifactChildrenInfo {
    // Preserve omitted children after the explicit order. validatePropertiesVsOrder reports the defect.
    const finalChildrenInfo = ModelDrafts.create(() => new ContainerArtifactChildrenInfo());
    for (const key of elementUIOrder) {
      const candidate = candidateChildrenInfo.get(key);
      if (candidate !== null && candidate !== undefined) {
        finalChildrenInfo.add(candidate);
      } else {
        this.reportBlueprintDifference(
          parsingResult,
          new ComparisonError(
            'jtr07',
            ComparisonErrorType.UNEXPECTED_KEY_IN_REAL_OBJECT,
            path.add(CedarModel.ui, CedarModel.order),
            null,
            key,
          ),
        );
      }
    }
    for (const child of candidateChildrenInfo.children) if (!finalChildrenInfo.has(child.name)) finalChildrenInfo.add(child);
    return finalChildrenInfo;
  }

  protected getCandidateChildrenInfo(
    containerProperties: JsonNode,
    partialKeyMap: Map<string, boolean>,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): ContainerArtifactChildrenInfo {
    // Generate the candidate children names list based on the unknown keys of "properties"
    const candidateChildrenInfo: ContainerArtifactChildrenInfo = ModelDrafts.create(() => new ContainerArtifactChildrenInfo());
    Object.keys(containerProperties).forEach((key) => {
      // No instance property takes an object internal's name. Java reads such a key as a child and
      // refuses it. Passing over it, as over an instance property's declaration, would drop it unseen.
      if (ReservedNames.isObjectInternal(key)) {
        throw new Error(`A child may not be named "${key}" at ${path.add(JsonSchema.properties, key).toString()}`);
      }
      if (ReservedNames.isReservedName(key)) {
        const property = ReaderUtil.getNode(containerProperties, key);
        const declaration =
          ReaderUtil.getString(property, JsonSchema.type) === 'array' ? ReaderUtil.getNode(property, JsonSchema.items) : property;
        const types = declaration?.[JsonSchema.atType];
        if ((Array.isArray(types) ? types : [types]).some((type) => childSchemaTypes.has(type))) {
          throw new Error(`Child schema uses a reserved instance property name at ${path.add(JsonSchema.properties, key).toString()}`);
        }
      }
      if (!partialKeyMap.has(key)) {
        const propertiesChildNode: JsonNode = ReaderUtil.getNode(containerProperties, key);

        if (typeof propertiesChildNode === 'object' && propertiesChildNode !== null) {
          // A child that is neither one instance nor several was left out, where Java refuses it. An
          // instance property's declaration is not a child, and Java passes over it, as this does.
          if (!ReservedNames.isReservedName(key)) {
            JsonArtifactShape.assertChildJsonSchemaType(propertiesChildNode, path.add(JsonSchema.properties, key), this.lenient);
          }
          let childDefinitionNode = propertiesChildNode;
          const typeOfItems = ReaderUtil.getString(propertiesChildNode, JsonSchema.type);
          if (typeOfItems == 'object') {
            // Single instance, parse forward
            this.readAndStoreCandidateChildInfo(
              childDefinitionNode,
              key,
              parsingResult,
              candidateChildrenInfo,
              path.add(JsonSchema.properties, key),
            );
          } else if (typeOfItems == 'array') {
            // Multiple instance, parse multi-info, then process 'items'
            childDefinitionNode = ReaderUtil.getNode(propertiesChildNode, JsonSchema.items);
            const childInfo: ChildDeploymentInfo | null = this.readAndStoreCandidateChildInfo(
              childDefinitionNode,
              key,
              parsingResult,
              candidateChildrenInfo,
              path.add(JsonSchema.properties, key, JsonSchema.items),
            );
            if (childInfo !== null) {
              // TODO: elevate this parsing to a separate class
              // Also handle maxItems inconsistencies.
              childInfo.multiInstance = true;
              childInfo.minItems = ReaderUtil.getNumber(propertiesChildNode, CedarModel.minItems);
              childInfo.maxItems = ReaderUtil.getNumber(propertiesChildNode, CedarModel.maxItems);
            }
          }
        }
      }
    });
    return candidateChildrenInfo;
  }

  protected generateAndValidateRequiredMap(
    elementRequired: Array<string>,
    requiredPartial: Array<string>,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): Map<string, boolean> {
    // Generate a map of the "required" list for caching reasons
    const elementRequiredMap: Map<string, boolean> = elementRequired.reduce((acc, current) => {
      acc.set(current, true);
      return acc;
    }, new Map<string, boolean>());

    // Check if all the keys of the "required" blueprint are present in the template's "required"
    for (const key of requiredPartial) {
      if (!elementRequiredMap.has(key)) {
        this.reportBlueprintDifference(
          parsingResult,
          new ComparisonError('jtr01', ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(JsonSchema.required), key),
        );
      }
    }
    return elementRequiredMap;
  }

  protected checkRequiredBothWays(
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    elementRequiredMap: Map<string, boolean>,
    elementRequired: Array<string>,
    requiredPartialKeyMap: Map<string, boolean>,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Both writers list every dynamic child in "required". A stored container may leave a child out,
    // which the meta-schema allows and the validator accepts, and the Java library reads it. So the
    // omission is a warning under every behavior: the container reads, but is not the written form.
    const childNames: Array<string> = candidateChildrenInfo.getChildrenNamesForRequired();
    for (const childName of childNames) {
      if (!elementRequiredMap.has(childName)) {
        parsingResult.addBlueprintComparisonWarning(
          new ComparisonError('jtr02', ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(JsonSchema.required), childName),
        );
      }
    }

    // Check if "required" contains extra nodes (not in blueprint, not in children name list)
    for (const key of elementRequired) {
      if (!requiredPartialKeyMap.has(key) && !candidateChildrenInfo.has(key)) {
        this.reportBlueprintDifference(
          parsingResult,
          new ComparisonError('jtr03', ComparisonErrorType.UNEXPECTED_KEY_IN_REAL_OBJECT, path.add(JsonSchema.required), key),
        );
      }
    }
  }

  protected extractUIPreferredLabelsAndDescriptions(
    containerUI: JsonNode,
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    _parsingResult: JsonArtifactParsingResult,
    _path: JsonPath,
  ) {
    // A container labels the children it chooses to. An entry is read where there is one and the child
    // keeps none where there is not — the field's own name and description are what a form falls back
    // to. This once demanded an entry for every child, which the meta-schema does not: `propertyLabels`
    // is required, its contents are not, and an empty one is a valid template. The demand also made
    // documents the Java library writes unreadable here.
    const containerUIPLabels = ReaderUtil.getStringMap(containerUI, CedarModel.propertyLabels);
    if (containerUIPLabels !== null) {
      for (const childInfo of candidateChildrenInfo.children) {
        if (containerUIPLabels.has(childInfo.name)) {
          childInfo.label = containerUIPLabels.get(childInfo.name) ?? null;
        }
      }
    }

    const containerUIPDescriptions = ReaderUtil.getStringMap(containerUI, CedarModel.propertyDescriptions);
    if (containerUIPDescriptions !== null) {
      for (const childInfo of candidateChildrenInfo.children) {
        if (containerUIPDescriptions.has(childInfo.name)) {
          childInfo.description = containerUIPDescriptions.get(childInfo.name) ?? null;
        }
      }
    }
  }

  /**
   * A blueprint difference, reported at the severity the behavior asks for.
   *
   * The blueprint describes what the library writes today; the templates CEDAR
   * served between 2018 and 2024 sometimes differ from it, because the canonical
   * form moved while they stayed as they were emitted. Rejecting those would
   * make the reader unable to open documents that demonstrably exist, so under a
   * behavior that tolerates known issues they are recorded as warnings instead.
   * `STRICT` keeps treating every one as an error.
   *
   * The difference is never discarded — a warning is still retrievable through
   * `getBlueprintComparisonWarnings`, so a caller that wants the stricter reading
   * can still get it without re-reading the document.
   */
  /**
   * Takes into the blueprint the `additionalProperties` of the source's `@context` schema, when it is
   * one of the two values the meta-schema allows there.
   *
   * The meta-schema accepts `false` and the URI-only schema in every template and element, whatever
   * children they hold, and so does the validator. Both writers state the URI-only schema exactly
   * when the container holds an attribute-value field, which is what the blueprint expects. A stored
   * container may state the other allowed value. The Java library reads it, so this reader reads it
   * too, and records the difference from the written form as a warning. Any other value is left in
   * the comparison, which refuses it.
   */
  protected acceptAllowedContextAdditionalProperties(
    blueprint: JsonNode,
    sourceProperties: JsonNode,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): void {
    const blueprintContext: JsonNode = ReaderUtil.getNode(blueprint, JsonSchema.atContext);
    const sourceContext: JsonNode = ReaderUtil.getNode(sourceProperties, JsonSchema.atContext);
    const expected: unknown = blueprintContext[TemplateProperty.additionalProperties];
    // A document can state its instances' `@context` schema as null or a scalar. The comparison reports
    // that, so no value is read from it here.
    const stated: unknown = ReaderUtil.states(sourceContext, TemplateProperty.additionalProperties)
      ? sourceContext[TemplateProperty.additionalProperties]
      : undefined;
    const uriOnlySchema: JsonNode = JsonTemplateFieldContentDynamic.ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_INSIDE;
    const isObject = (value: unknown): value is Record<string, unknown> =>
      value !== null && typeof value === 'object' && !Array.isArray(value);
    const uriOnly = (value: unknown): boolean =>
      isObject(value) &&
      Object.keys(value).length === Object.keys(uriOnlySchema).length &&
      Object.entries(uriOnlySchema).every(([key, required]) => Object.hasOwn(value, key) && value[key] === required);
    const allowed = (value: unknown): boolean => value === false || uriOnly(value);
    if (!allowed(stated) || !allowed(expected) || uriOnly(stated) === uriOnly(expected)) return;
    parsingResult.addBlueprintComparisonWarning(
      new ComparisonError(
        'jtr10',
        ComparisonErrorType.VALUE_MISMATCH,
        path.add(JsonSchema.properties, JsonSchema.atContext, TemplateProperty.additionalProperties),
      ),
    );
    blueprintContext[TemplateProperty.additionalProperties] = stated === false ? false : ReaderUtil.deepClone(uriOnlySchema);
  }

  protected reportBlueprintDifference(parsingResult: JsonArtifactParsingResult, error: ComparisonError): void {
    if (this.behavior.useWarningForKnownIssues() && JsonObjectComparator.isKnownProductionVariation(error.errorPath)) {
      parsingResult.addBlueprintComparisonWarning(error);
    } else {
      parsingResult.addBlueprintComparisonError(error);
    }
  }

  protected extractIRIMappings(
    elementProperties: JsonNode,
    candidateChildrenInfo: ContainerArtifactChildrenInfo,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Get the IRI mappings
    const elementPropertiesContext: JsonNode = ReaderUtil.getNode(elementProperties, JsonSchema.atContext);
    const elementIRIMap: JsonNode = ReaderUtil.getNode(elementPropertiesContext, JsonSchema.properties);
    for (const childInfo of candidateChildrenInfo.children) {
      if (this.includeInIRIMapping(childInfo)) {
        const isAttributeValue = childInfo.uiInputType === UiInputType.ATTRIBUTE_VALUE;
        if (elementIRIMap === null || !Object.hasOwn(elementIRIMap, childInfo.name)) {
          if (isAttributeValue) continue;
          this.reportBlueprintDifference(
            parsingResult,
            new ComparisonError(
              'jtr06',
              ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT,
              path.add(JsonSchema.properties, JsonSchema.atContext, JsonSchema.properties, childInfo.name, JsonSchema.enum, 0),
            ),
          );
          continue;
        }
        const iriEnum: JsonNode = ReaderUtil.getNode(elementIRIMap, childInfo.name);
        const iriList: Array<string> = ReaderUtil.getStringList(iriEnum, JsonSchema.enum);
        if (iriList === null || iriList.length != 1) {
          this.reportBlueprintDifference(
            parsingResult,
            new ComparisonError(
              'jtr06',
              ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT,
              path.add(JsonSchema.properties, JsonSchema.atContext, JsonSchema.properties, childInfo.name, JsonSchema.enum, 0),
            ),
          );
        } else {
          if (childInfo instanceof AbstractDynamicChildDeploymentInfo) {
            ReaderUtil.assertStandaloneIri(iriList[0], JsonSchema.enum);
            childInfo.iri = iriList[0];
          }
        }
      }
    }
  }

  protected readInstanceTypeSpecification(
    artifact: AbstractContainerArtifact,
    artifactSourceObject: JsonNode,
    _parsingResult: JsonArtifactParsingResult,
  ) {
    const properties: JsonNode = ReaderUtil.getNode(artifactSourceObject, JsonSchema.properties);
    if (properties !== null) {
      const atType: JsonNode = ReaderUtil.getNode(properties, JsonSchema.atType);
      if (atType !== null) {
        const oneOf: Array<JsonNode> = ReaderUtil.getNodeList(atType, JsonSchema.oneOf);
        if (oneOf !== null && oneOf.length > 0) {
          const singleHasEnum = ReaderUtil.states(oneOf[0], JsonSchema.enum);
          const arrayItems = oneOf.length > 1 ? ReaderUtil.getNode(oneOf[1], JsonSchema.items) : null;
          const arrayHasEnum = arrayItems !== null && ReaderUtil.states(arrayItems, JsonSchema.enum);
          if (singleHasEnum || arrayHasEnum) {
            const rawSingle = singleHasEnum ? oneOf[0][JsonSchema.enum] : undefined;
            if (!Array.isArray(rawSingle) || rawSingle.length === 0) {
              throw new Error('Instance types must be a nonempty array of IRIs');
            }
            const oneOfEnum = rawSingle.map((entry: unknown) => {
              if (typeof entry !== 'string') throw new Error('Instance type must be an IRI string');
              if (!this.lenient) ReaderUtil.assertStandaloneIri(entry, JsonSchema.enum);
              return entry;
            });
            if (arrayHasEnum && JSON.stringify(rawSingle) !== JSON.stringify(arrayItems![JsonSchema.enum])) {
              throw new Error('Both forms of @type must allow the same types');
            }
            artifact.instanceTypeSpecifications = oneOfEnum;
          }
        }
      }
    }
  }
}
