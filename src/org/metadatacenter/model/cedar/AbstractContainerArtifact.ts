import { ModelCopies, copyModelMetadata, mutable, ModelDrafts, sameModelOrigin } from './ModelCopies';
import { StoredValueRequirements } from './StoredValueRequirements';
import { AbstractSchemaArtifact } from './AbstractSchemaArtifact';
import { ContainerArtifactChildrenInfo } from './deployment/ContainerArtifactChildrenInfo';
import { TemplateChild } from './types/basic-types/TemplateChild';
import { AdditionalProperties } from './types/wrapped-types/AdditionalProperties';
import { TemplateElement } from './element/TemplateElement';
import { TemplateField } from './field/TemplateField';
import { CedarArtifactType } from './types/cedar-types/CedarArtifactType';
import { AbstractChildDeploymentInfo } from './deployment/AbstractChildDeploymentInfo';
import { CedarFieldType } from './types/cedar-types/CedarFieldType';
import { ReservedNames } from './ReservedNames';
import { IdentifierPolicy } from '../../policy/IdentifierPolicy';
import { JavaStrings } from './util/JavaStrings';

export abstract class AbstractContainerArtifact extends AbstractSchemaArtifact {
  private childrenInfo: ContainerArtifactChildrenInfo = ModelDrafts.create(() => new ContainerArtifactChildrenInfo());
  private childMap: Map<string, TemplateChild> = new Map<string, TemplateChild>();
  private instanceTypes: string[] = [];

  get instanceTypeSpecifications(): string[] {
    return [...this.instanceTypes];
  }
  set instanceTypeSpecifications(types: string[]) {
    if (!Array.isArray(types) || types.some((type) => !IdentifierPolicy.isValid(type)) || new Set(types).size !== types.length) {
      throw new Error('Instance types must be unique absolute IRIs');
    }
    this.instanceTypes = [...types];
  }

  /** Compatibility accessor for callers authoring one type. */
  get instanceTypeSpecification(): string | null {
    return this.instanceTypeSpecifications[0] ?? null;
  }
  set instanceTypeSpecification(value: string | null) {
    this.instanceTypeSpecifications = value === null ? [] : [value];
  }

  addChild(templateChild: TemplateChild, deploymentInfo: AbstractChildDeploymentInfo): void {
    mutable(this);
    AbstractContainerArtifact.refuseReservedChildName(this, templateChild, deploymentInfo.name);
    this.childrenInfo.add(deploymentInfo);
    this.childMap.set(deploymentInfo.name, templateChild);
  }

  /** A changed parent sharing its immutable children; no previously built artifact is edited. */
  withChild(templateChild: TemplateChild, deploymentInfo: AbstractChildDeploymentInfo): this {
    const next = Object.assign(Object.create(Object.getPrototypeOf(this)), this) as this;
    next.childrenInfo = this.childrenInfo.copyForDraft();
    next.childMap = new Map(this.childMap);
    copyModelMetadata(this, next);
    const previous = this.childMap.get(deploymentInfo.name);
    if (previous !== undefined && !sameModelOrigin(previous, templateChild)) {
      StoredValueRequirements.delete(next, deploymentInfo.name);
    }
    next.addChild(templateChild, deploymentInfo);
    return ModelCopies.snapshot(next);
  }

  /**
   * A child may not take a name {@link ReservedNames} reserves, nor an attribute-value field its parent's
   * YAML keys, nor a name with no visible character, which names an instance property no reader can
   * tell apart. Blank is Java's `String.isBlank`: whitespace and the space separators other than the
   * three no-break spaces.
   */
  private static refuseReservedChildName(parent: AbstractContainerArtifact, child: TemplateChild, name: string): void {
    if (JavaStrings.isBlank(name)) {
      throw new Error('A child key must not be blank.');
    }
    const attributeValue =
      child.cedarArtifactType === CedarArtifactType.TEMPLATE_FIELD &&
      (child as TemplateField).cedarFieldType === CedarFieldType.ATTRIBUTE_VALUE;
    const kind = parent.cedarArtifactType === CedarArtifactType.TEMPLATE ? 'template' : 'element';
    if (attributeValue ? ReservedNames.isReservedAttributeValueFieldName(name, kind) : ReservedNames.isReservedName(name)) {
      throw new Error(`Child name "${name}" is reserved for CEDAR instance metadata.`);
    }
  }

  getChildrenInfo(): ContainerArtifactChildrenInfo {
    return this.childrenInfo;
  }

  getAdditionalProperties(): AdditionalProperties {
    if (this.childrenInfo.hasAttributeValue()) {
      return AdditionalProperties.ALLOW_ATTRIBUTE_VALUE;
    } else {
      return AdditionalProperties.FALSE;
    }
  }

  getChild(childName: string): TemplateChild | null {
    return this.childMap.get(childName) ?? null;
  }

  getElement(childName: string): TemplateElement | null {
    const templateChild: TemplateChild | null = this.getChild(childName);
    if (templateChild !== null && templateChild.cedarArtifactType === CedarArtifactType.TEMPLATE_ELEMENT) {
      return templateChild as TemplateElement;
    }
    return null;
  }

  getField(childName: string): TemplateField | null {
    const templateChild: TemplateChild | null = this.getChild(childName);
    if (templateChild !== null && templateChild.cedarArtifactType === CedarArtifactType.TEMPLATE_FIELD) {
      return templateChild as TemplateField;
    }
    return null;
  }

  getChildInfo(childName: string): AbstractChildDeploymentInfo | null {
    return this.childrenInfo.get(childName);
  }

  public override requiresExtendedModelVersion(): boolean {
    for (const name of this.childrenInfo.getChildrenNames()) {
      const child = this.childMap.get(name);
      if (child !== undefined && child.requiresExtendedModelVersion()) {
        return true;
      }
    }
    return false;
  }
}
