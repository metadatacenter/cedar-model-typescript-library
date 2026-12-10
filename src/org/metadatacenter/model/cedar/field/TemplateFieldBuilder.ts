import { mutable } from '../ModelCopies';
import { AbstractArtifactBuilder } from '../AbstractArtifacBuilder';
import { TemplateField } from './TemplateField';

export abstract class TemplateFieldBuilder extends AbstractArtifactBuilder {
  protected skos_altLabel: Array<string> | null = null;
  protected skos_prefLabel: string | null = null;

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

  protected buildInternal(artifact: TemplateField): void {
    super.buildInternal(artifact);
    mutable(artifact).skos_altLabel = this.skos_altLabel;
    mutable(artifact).skos_prefLabel = this.skos_prefLabel;
  }
}
