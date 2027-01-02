import { mutable } from '../ModelCopies';
import { AbstractArtifactBuilder } from '../AbstractArtifacBuilder';
import { TemplateField } from './TemplateField';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';

export abstract class TemplateFieldBuilder extends AbstractArtifactBuilder {
  protected skos_altLabel: Array<string> | null = null;
  protected skos_prefLabel: string | null = null;
  protected instanceTypeSpecifications: string[] = [];

  withAlternateLabels(altLabels: readonly string[] | null): this {
    this.skos_altLabel = altLabels === null ? null : [...altLabels];
    return this;
  }

  addAlternateLabel(label: string): this {
    if (this.skos_altLabel === null) {
      this.skos_altLabel = [];
    }
    this.skos_altLabel.push(label);
    return this;
  }

  withPreferredLabel(prefLabel: string | null): this {
    this.skos_prefLabel = prefLabel;
    return this;
  }

  withInstanceTypeSpecification(instanceType: string | null): this {
    if (instanceType !== null) {
      StandaloneIriPolicy.assertStandalone(instanceType, 'instanceType');
    }
    this.instanceTypeSpecifications = instanceType === null ? [] : [instanceType];
    return this;
  }

  withInstanceTypeSpecifications(instanceTypes: readonly string[]): this {
    instanceTypes.forEach((type) => StandaloneIriPolicy.assertStandalone(type, 'instanceType'));
    this.instanceTypeSpecifications = [...instanceTypes];
    return this;
  }

  protected buildInternal(artifact: TemplateField): void {
    super.buildInternal(artifact);
    mutable(artifact).skos_altLabel = this.skos_altLabel;
    mutable(artifact).skos_prefLabel = this.skos_prefLabel;
    if (this.instanceTypeSpecifications.length > 0) {
      mutable(artifact).instanceTypeSpecifications = this.instanceTypeSpecifications;
    }
  }
}
