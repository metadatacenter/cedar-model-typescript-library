import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { StaticRichTextField } from './StaticRichTextField';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonStaticFieldWriter } from '../JsonStaticFieldWriter';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';

export class JsonFieldWriterStaticRichText extends JsonStaticFieldWriter {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  protected override expandUiNode(uiNode: JsonNode, field: StaticRichTextField): void {
    if (field.content !== null) {
      uiNode[CedarModel.content] = field.content;
    }
  }
}
