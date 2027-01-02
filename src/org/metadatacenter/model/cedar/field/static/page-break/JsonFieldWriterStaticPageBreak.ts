import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { StaticPageBreakField } from './StaticPageBreakField';
import { JsonStaticFieldWriter } from '../JsonStaticFieldWriter';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { CedarModel } from '../../../constants/CedarModel';

export class JsonFieldWriterStaticPageBreak extends JsonStaticFieldWriter {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  protected override expandUiNode(uiNode: JsonNode, field: StaticPageBreakField): void {
    if (field.content !== null) {
      uiNode[CedarModel.content] = field.content;
    }
  }
}
