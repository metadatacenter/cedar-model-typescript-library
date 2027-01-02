import { YamlWriterBehavior } from '../../../behavior/YamlWriterBehavior';
import { YamlElementInstanceWriter } from './YamlElementInstanceWriter';
import { YamlTemplateInstanceWriter } from './YamlTemplateInstanceWriter';
import { SchemaYamlWriters } from './SchemaYamlWriters';

/** The YAML writers of every artifact, schema artifacts and instances alike. */
export class CedarYamlWriters extends SchemaYamlWriters {
  private readonly yamlTemplateInstanceWriter: YamlTemplateInstanceWriter;
  private readonly yamlElementInstanceWriter: YamlElementInstanceWriter;

  private constructor(behavior: YamlWriterBehavior) {
    super(behavior);
    // The writer of an element instance takes the other from this set, so it comes second.
    this.yamlTemplateInstanceWriter = YamlTemplateInstanceWriter.getFor(behavior, this);
    this.yamlElementInstanceWriter = YamlElementInstanceWriter.getFor(behavior, this);
  }

  public static getStrict(): CedarYamlWriters {
    return new CedarYamlWriters(YamlWriterBehavior.STRICT);
  }

  public static getFor(behavior: YamlWriterBehavior): CedarYamlWriters {
    return new CedarYamlWriters(behavior);
  }

  public getTemplateInstanceWriter(): YamlTemplateInstanceWriter {
    return this.yamlTemplateInstanceWriter;
  }

  /** The writer of an element instance that stands on its own, outside a template instance. */
  public getElementInstanceWriter(): YamlElementInstanceWriter {
    return this.yamlElementInstanceWriter;
  }
}
