import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { JsonElementInstanceWriter } from './JsonElementInstanceWriter';
import { JsonTemplateInstanceWriter } from './JsonTemplateInstanceWriter';
import { SchemaJsonWriters } from './SchemaJsonWriters';

/** The JSON writers of every artifact, schema artifacts and instances alike. */
export class CedarJsonWriters extends SchemaJsonWriters {
  private readonly jsonTemplateInstanceWriter: JsonTemplateInstanceWriter;
  private readonly jsonElementInstanceWriter: JsonElementInstanceWriter;

  private constructor(behavior: JsonWriterBehavior) {
    super(behavior);
    // The writer of an element instance takes the other from this set, so it comes second.
    this.jsonTemplateInstanceWriter = JsonTemplateInstanceWriter.getFor(behavior, this);
    this.jsonElementInstanceWriter = JsonElementInstanceWriter.getFor(behavior, this);
  }

  public static getStrict(): CedarJsonWriters {
    return new CedarJsonWriters(JsonWriterBehavior.STRICT);
  }

  public static getFebruary2024(): CedarJsonWriters {
    return new CedarJsonWriters(JsonWriterBehavior.FEBRUARY_2024);
  }

  public static getFor(behavior: JsonWriterBehavior): CedarJsonWriters {
    return new CedarJsonWriters(behavior);
  }

  public getTemplateInstanceWriter(): JsonTemplateInstanceWriter {
    return this.jsonTemplateInstanceWriter;
  }

  /** The writer of an element instance that stands on its own, outside a template instance. */
  public getElementInstanceWriter(): JsonElementInstanceWriter {
    return this.jsonElementInstanceWriter;
  }
}
