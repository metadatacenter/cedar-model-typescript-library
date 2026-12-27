import { stringifySchema } from './stringifySchema';
import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { JavascriptType } from '../../../model/cedar/types/wrapped-types/JavascriptType';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { ArtifactSchema } from '../../../model/cedar/types/wrapped-types/ArtifactSchema';
import { JsonAbstractArtifactWriter } from './JsonAbstractArtifactWriter';
import { AdditionalProperties } from '../../../model/cedar/types/wrapped-types/AdditionalProperties';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { CheckboxField } from '../../../model/cedar/field/dynamic/checkbox/CheckboxField';
import { ListField } from '../../../model/cedar/field/dynamic/list/ListField';
import { RadioField } from '../../../model/cedar/field/dynamic/radio/RadioField';
import { ChoiceOptionEntity } from '../../../model/cedar/field/ChoiceOptionEntity';
import { CedarJsonWriters } from './CedarJsonWriters';
import { AbstractDynamicChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractDynamicChildDeploymentInfo';
import { AbstractFieldChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractFieldChildDeploymentInfo';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';
import { ControlledTermFieldImpl } from '../../../model/cedar/field/dynamic/controlled-term/ControlledTermFieldImpl';
import { TextFieldImpl } from '../../../model/cedar/field/dynamic/textfield/TextFieldImpl';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';

export abstract class JsonTemplateFieldWriterInternal extends JsonAbstractArtifactWriter {
  protected constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  protected expandPropertiesNode(propertiesObject: JsonNode): void {
    propertiesObject[JsonSchema.properties] = JsonTemplateFieldContentDynamic.createPropertiesLiteral(
      this.behavior.usePropertiesAtLanguage(),
    );
  }

  protected expandRequiredNode(requiredObject: JsonNode): void {
    requiredObject[JsonSchema.required] = [JsonSchema.atValue];
  }

  protected expandUINode(uiNode: JsonNode, field: TemplateField, childInfo: AbstractChildDeploymentInfo): void {
    if (childInfo instanceof AbstractDynamicChildDeploymentInfo) {
      if (childInfo.hidden) {
        uiNode[CedarModel.Ui.hidden] = childInfo.hidden;
      }
      // A line placement and a value recommendation are a dynamic field's, and only its own `_ui`
      // has room for either.
      if (childInfo instanceof AbstractFieldChildDeploymentInfo) {
        if (childInfo.continuePreviousLine) {
          uiNode[CedarModel.Ui.continuePreviousLine] = childInfo.continuePreviousLine;
        }
        if (childInfo.valueRecommendationEnabled && field.supportsValueRecommendation()) {
          uiNode[CedarModel.Ui.valueRecommendationEnabled] = childInfo.valueRecommendationEnabled;
        }
      }
    }
    // Standalone fields retain their own flags; children use deployment info. Emit the
    // fallback flags in Java's order: hidden, continuePreviousLine, valueRecommendation.
    if (uiNode[CedarModel.Ui.hidden] === undefined && field.hidden) {
      uiNode[CedarModel.Ui.hidden] = true;
    }
    if (uiNode[CedarModel.Ui.continuePreviousLine] === undefined && field.continuePreviousLine) {
      uiNode[CedarModel.Ui.continuePreviousLine] = true;
    }
    if (
      uiNode[CedarModel.Ui.valueRecommendationEnabled] === undefined &&
      (field instanceof ControlledTermFieldImpl || field instanceof TextFieldImpl) &&
      field.valueRecommendationEnabled
    ) {
      uiNode[CedarModel.Ui.valueRecommendationEnabled] = true;
    }
  }

  protected buildUIObject(field: TemplateField, childInfo: AbstractChildDeploymentInfo): JsonNode {
    const uiNode: JsonNode = {
      [CedarModel.inputType]: this.atomicWriter.write(field.cedarFieldType.getUiInputType()),
    };
    const uiObject: JsonNode = {
      [CedarModel.ui]: uiNode,
    };
    this.expandUINode(uiNode, field, childInfo);
    return uiObject;
  }

  protected expandTypeNode(_typeNode: JsonNode, _field: TemplateField): void {}

  protected expandValueConstraintsNode(vcNode: JsonNode, field: TemplateField, childInfo: AbstractChildDeploymentInfo): void {
    // Whether a field is required or recommended is what its parent says of it, in the deployment
    // info. A field written on its own has no parent, so its deployment info says neither, and the
    // requiredValue the meta-schema requires is false, as in Java's writer.
    if (childInfo instanceof AbstractDynamicChildDeploymentInfo) {
      vcNode[CedarModel.requiredValue] = childInfo.requiredValue;
      if (childInfo.recommendedValue) {
        vcNode[CedarModel.ValueConstraints.recommendedValue] = childInfo.recommendedValue;
      }
    }
  }

  protected buildValueConstraintsObject(field: TemplateField, childInfo: AbstractChildDeploymentInfo): JsonNode {
    const vcNode: JsonNode = JsonNode.getEmpty();
    const vcObject = {
      [CedarModel.valueConstraints]: vcNode,
    };
    this.expandValueConstraintsNode(vcNode, field, childInfo);
    return vcObject;
  }

  protected expandLiterals(field: CheckboxField | ListField | RadioField, vcNode: JsonNode) {
    const literals: Array<JsonNode> = JsonNode.getEmptyList();
    field.valueConstraints.literals.forEach((option: ChoiceOptionEntity) => {
      const literal = JsonNode.getEmpty();
      literal[CedarModel.label] = option.label;
      if (option.statesSelectedByDefault || option.selectedByDefault) {
        literal[CedarModel.selectedByDefault] = option.selectedByDefault;
      }
      literals.push(literal);
    });
    if (literals.length > 0) {
      vcNode[CedarModel.literals] = literals;
    }
  }

  public getAsJsonString(field: TemplateField, indent: number = 2): string {
    return stringifySchema(this.getAsJsonNode(field, ChildDeploymentInfo.standalone()), indent);
  }

  public getAsJsonNode(field: TemplateField): JsonNode;
  public getAsJsonNode(field: TemplateField, childInfo: AbstractChildDeploymentInfo): JsonNode;
  public getAsJsonNode(field: TemplateField, childInfo: AbstractChildDeploymentInfo = ChildDeploymentInfo.standalone()): JsonNode {
    if (field.isUnresolvedValueConstraint()) {
      throw new Error(
        `Cannot write unresolved bound field "${field.schema_name ?? ''}" to JSON: resolve its value constraint reference (${field.valueConstraintRef?.key()}) first.`,
      );
    }

    const propertiesObject: JsonNode = JsonNode.getEmpty();
    this.expandPropertiesNode(propertiesObject);

    const requiredObject: JsonNode = JsonNode.getEmpty();
    this.expandRequiredNode(requiredObject);

    const uiObject: JsonNode = this.buildUIObject(field, childInfo);

    const vcObject: JsonNode = this.buildValueConstraintsObject(field, childInfo);

    const typeNode: JsonNode = {
      [CedarModel.type]: this.atomicWriter.write(JavascriptType.OBJECT),
    };
    this.expandTypeNode(typeNode, field);

    const schemaVersion = field.requiresExtendedModelVersion() ? SchemaVersion.EXTENDED : SchemaVersion.CURRENT;
    const valueConstraintRefNode: JsonNode =
      field.valueConstraintRef !== null ? { [CedarModel.valueConstraintRef]: field.valueConstraintRef.toJsonNode() } : JsonNode.getEmpty();

    const rendering = field.extensions.applyJson({
      [JsonSchema.atId]: this.atomicWriter.write(field.at_id),
      [JsonSchema.atType]: this.atomicWriter.write(field.cedarArtifactType),
      [JsonSchema.atContext]: this.macroContext(field),
      ...typeNode,
      [TemplateProperty.title]: field.title,
      [TemplateProperty.description]: field.description,
      ...uiObject,
      ...vcObject,
      ...propertiesObject,
      ...requiredObject,
      ...this.macroAnnotations(field),
      ...this.macroSchemaNameAndDescription(field),
      ...this.macroProvenance(field, this.atomicWriter),
      ...this.macroSkos(field),
      ...this.macroStatusAndVersion(field, this.atomicWriter),
      ...this.macroPreviousVersion(field),
      ...this.macroDerivedFrom(field),
      // The model version names the model the rendering conforms to, so it is the writer's to state
      // and not the document's to carry forward. Bound fields emit 1.7.0; ordinary fields keep 1.6.0.
      [JsonSchema.schemaVersion]: this.atomicWriter.write(schemaVersion),
      [TemplateProperty.additionalProperties]: this.atomicWriter.write(AdditionalProperties.FALSE),
      ...this.macroSchemaIdentifier(field),
      [CedarModel.schema]: this.atomicWriter.write(ArtifactSchema.CURRENT),
      ...valueConstraintRefNode,
    });
    return this.nestAnnotations(rendering, field);
  }

  protected macroContext(field: TemplateField) {
    const context = JsonTemplateFieldContentDynamic.createContext();
    if (field.language !== Language.NULL) {
      context[JsonSchema.atLanguage] = this.atomicWriter.write(field.language);
    }
    return context;
  }
}
