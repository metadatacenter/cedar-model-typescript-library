import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { Annotations } from '../../../model/cedar/annotation/Annotations';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { AnnotationAtId } from '../../../model/cedar/annotation/AnnotationAtId';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { AnnotationAtValue } from '../../../model/cedar/annotation/AnnotationAtValue';

export class JsonAnnotationsWriter {
  private behavior: JsonWriterBehavior;

  public constructor(behavior: JsonWriterBehavior) {
    this.behavior = behavior;
  }

  public write(annotations: Annotations | null): JsonNode {
    const annotationsJson: JsonNode = JsonNode.getEmpty();
    const annotation = JsonAnnotationsWriter.annotationsNode(annotations);
    if (annotation !== null) {
      annotationsJson[CedarModel.annotations] = annotation;
    }
    return annotationsJson;
  }

  /** The `@context` term that nests an artifact's `_annotations` into the artifact, and its value. */
  public static readonly NEST_TERM = CedarModel.annotations;
  public static readonly NEST = '@nest';

  /** Whether the writer writes these annotations, and so the `@context` term that nests them. */
  public static writes(annotations: Annotations | null): boolean {
    return annotations !== null && annotations.getSize() > 0;
  }

  /**
   * A schema artifact's rendering with `"_annotations": "@nest"` as the last entry of its `@context`
   * where it has annotations, and with no such entry where it has none. Without the term a JSON-LD
   * processor drops the annotations, since no context maps `_annotations`. Java's renderer writes the
   * term in the same place.
   */
  public static nestInSchemaContext(rendering: JsonNode, annotations: Annotations | null): JsonNode {
    const context = rendering[JsonSchema.atContext];
    if (context === null || typeof context !== 'object' || Array.isArray(context)) return rendering;
    delete (context as JsonNode)[JsonAnnotationsWriter.NEST_TERM];
    if (JsonAnnotationsWriter.writes(annotations)) {
      (context as JsonNode)[JsonAnnotationsWriter.NEST_TERM] = JsonAnnotationsWriter.NEST;
    }
    return rendering;
  }

  /** The `_annotations` object the writer writes for these annotations, or null where it writes none. */
  public static annotationsNode(annotations: Annotations | null): JsonNode | null {
    if (annotations === null || !JsonAnnotationsWriter.writes(annotations)) return null;
    const annotation = JsonNode.getEmpty();
    annotations.getAnnotationNames().forEach((name) => {
      const src = annotations.get(name);
      if (src instanceof AnnotationAtId) {
        annotation[name] = {
          [JsonSchema.atId]: src.getAtId(),
        };
      } else if (src instanceof AnnotationAtValue) {
        annotation[name] = {
          [JsonSchema.atValue]: src.getAtValue(),
        };
      }
    });
    return annotation;
  }
}
