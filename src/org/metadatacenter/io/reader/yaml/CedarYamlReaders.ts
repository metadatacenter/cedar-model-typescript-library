import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { YamlAbstractArtifactReader } from './YamlAbstractArtifactReader';
import { YamlTemplateReader } from './YamlTemplateReader';
import { YamlTemplateElementReader } from './YamlTemplateElementReader';
import { YamlTemplateFieldReader } from './YamlTemplateFieldReader';
import { YamlElementInstanceReader } from './YamlElementInstanceReader';
import { YamlTemplateInstanceReader } from './YamlTemplateInstanceReader';
import { YamlValueConstraintReader } from './YamlValueConstraintReader';

export class CedarYamlReaders {
  private readonly isCompact: boolean;

  private constructor(isCompact: boolean) {
    this.isCompact = isCompact;
  }

  public static getStrict(): CedarYamlReaders {
    return new CedarYamlReaders(false);
  }

  /**
   * Readers for the compact form, which omits the model version and the rest of what the system
   * records about an artifact. The readers above refuse that form: reading it has to be asked for,
   * here as in the Java library.
   */
  public static getStrictForCompact(): CedarYamlReaders {
    return new CedarYamlReaders(true);
  }

  /**
   * The named accessors the JSON side has had all along.
   *
   * Without them a consumer reading YAML has to import the concrete reader by
   * deep path, which makes the two serialisations look less interchangeable
   * than they are — the whole point being that either one yields the same
   * `Template`.
   */
  public getTemplateReader(): YamlTemplateReader {
    return YamlTemplateReader.getForForm(this.isCompact);
  }

  public getTemplateElementReader(): YamlTemplateElementReader {
    return YamlTemplateElementReader.getForForm(this.isCompact);
  }

  public getTemplateFieldReader(): YamlTemplateFieldReader {
    return YamlTemplateFieldReader.getForForm(this.isCompact);
  }

  public getTemplateInstanceReader(): YamlTemplateInstanceReader {
    return YamlTemplateInstanceReader.getStrict();
  }

  /** The reader of an element instance that stands on its own, outside a template instance. */
  public getElementInstanceReader(): YamlElementInstanceReader {
    return YamlElementInstanceReader.getStrict();
  }

  public getValueConstraintReader(): YamlValueConstraintReader {
    return YamlValueConstraintReader.getForForm(this.isCompact);
  }

  public getReaderForArtifactType(
    cedarArtifactType: CedarArtifactType,
  ): YamlAbstractArtifactReader | YamlTemplateInstanceReader | YamlElementInstanceReader {
    switch (cedarArtifactType) {
      case CedarArtifactType.TEMPLATE:
        return YamlTemplateReader.getForForm(this.isCompact);
      case CedarArtifactType.TEMPLATE_ELEMENT:
        return YamlTemplateElementReader.getForForm(this.isCompact);
      case CedarArtifactType.TEMPLATE_FIELD:
        return YamlTemplateFieldReader.getForForm(this.isCompact);
      case CedarArtifactType.STATIC_TEMPLATE_FIELD:
        return YamlTemplateFieldReader.getForForm(this.isCompact);
      case CedarArtifactType.TEMPLATE_INSTANCE:
        return YamlTemplateInstanceReader.getStrict();
      case CedarArtifactType.ELEMENT_INSTANCE:
        return YamlElementInstanceReader.getStrict();
      case CedarArtifactType.VALUE_CONSTRAINT:
        return YamlValueConstraintReader.getForForm(this.isCompact);
      default:
        throw new Error(`No YAML reader available for CedarArtifactType: ${cedarArtifactType}`);
    }
  }
}
