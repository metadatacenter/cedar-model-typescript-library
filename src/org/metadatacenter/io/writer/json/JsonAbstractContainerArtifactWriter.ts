import { JsonTemplateContent } from '../../../model/cedar/util/serialization/JsonTemplateContent';
import { UNBOUNDED_MAX_ITEMS } from '../../../model/cedar/deployment/ItemBounds';
import { JsonAbstractArtifactWriter } from './JsonAbstractArtifactWriter';
import { AbstractContainerArtifact } from '../../../model/cedar/AbstractContainerArtifact';
import { JsonContainerArtifactContent } from '../../../model/cedar/util/serialization/JsonContainerArtifactContent';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { TemplateChild } from '../../../model/cedar/types/basic-types/TemplateChild';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { WriterUtil } from '../WriterUtil';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';
import { ReaderUtil } from '../../reader/ReaderUtil';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';

export abstract class JsonAbstractContainerArtifactWriter extends JsonAbstractArtifactWriter {
  /** Prefix-named children share the existing namespace; a different mapping would rebind metadata. */
  protected mergeChildIriMappings(contextProperties: JsonNode, childIriMap: JsonNode): JsonNode {
    const result = { ...contextProperties };
    const standard = ReaderUtil.getNode(
      ReaderUtil.getNode(JsonTemplateContent.PROPERTIES_PARTIAL, JsonSchema.atContext),
      JsonSchema.properties,
    );
    for (const [name, mapping] of Object.entries(childIriMap)) {
      const prefix = ReaderUtil.getNode(standard, name);
      if (prefix?.type === 'string' && prefix?.format === 'uri') {
        if (
          ReaderUtil.getStringList(mapping as JsonNode, JsonSchema.enum)?.[0] !== ReaderUtil.getStringList(prefix, JsonSchema.enum)?.[0]
        ) {
          throw new Error(`Property IRI for child '${name}' conflicts with its JSON-LD namespace`);
        }
        result[name] = ReaderUtil.deepClone(prefix);
      } else result[name] = mapping;
    }
    return result;
  }

  /**
   * The container's own context. Its language belongs here, beside the prefixes, where the readers in
   * both libraries look for it and where the Java writer puts it. The schema of an instance's context
   * under `properties` takes no `@language`, and the meta-schema refuses one there.
   */
  protected macroContext(artifact: AbstractContainerArtifact) {
    if (artifact.language === Language.NULL) return JsonContainerArtifactContent.CONTEXT_VERBATIM;
    const context = ReaderUtil.deepClone(JsonContainerArtifactContent.CONTEXT_VERBATIM);
    context[JsonSchema.atLanguage] = this.atomicWriter.write(artifact.language);
    return context;
  }

  protected getChildMapAsJson(container: AbstractContainerArtifact): JsonNode {
    const childMap: JsonNode = JsonNode.getEmpty();

    container
      .getChildrenInfo()
      .getChildrenNames()
      .forEach((childName: string) => {
        const child: TemplateChild | null = container.getChild(childName);
        if (child != null) {
          let childDefinition: JsonNode = JsonNode.getEmpty();
          const childMetaAbstract: AbstractChildDeploymentInfo | null = container.getChildrenInfo().get(childName);
          if (childMetaAbstract !== null) {
            if (child instanceof TemplateField) {
              childDefinition = this.writers.getFieldWriterForType(child.cedarFieldType).getAsJsonNode(child, childMetaAbstract);
            } else {
              childDefinition = this.writers.getTemplateElementWriter().getAsJsonNode(child);
            }
          }
          if (childMetaAbstract !== null) {
            const {
              isMultiInstance,
              minItems: constMinItems,
              maxItems: constMaxItems,
            } = WriterUtil.getMultiMinMax(child, childMetaAbstract);
            let minItems = constMinItems;
            const maxItems = constMaxItems;
            // If multi-instance, wrap the definition
            if (isMultiInstance) {
              if (minItems === null) {
                minItems = AbstractChildDeploymentInfo.defaultMinItems;
              }
              const minMax = JsonNode.getEmpty();
              minMax[CedarModel.minItems] = minItems;
              // A maximum of 0 is the Template Editor's "no upper bound", which JSON Schema, and so
              // the validator, reads as "no items". Leaving it out is JSON Schema's "no upper bound".
              if (maxItems !== null && maxItems !== UNBOUNDED_MAX_ITEMS) {
                minMax[CedarModel.maxItems] = maxItems;
              }
              childDefinition = {
                [JsonSchema.type]: 'array',
                ...minMax,
                [JsonSchema.items]: childDefinition,
              };
            }
            childMap[childName] = childDefinition;
          }
        }
      });

    return childMap;
  }

  protected expandInstanceTypeSpecification(container: AbstractContainerArtifact, extendedProperties: JsonNode) {
    // Inject instance type specification, if present
    if (container.instanceTypeSpecifications.length > 0) {
      const atTypeNode = ReaderUtil.getNode(extendedProperties, JsonSchema.atType);
      const oneOfNode = ReaderUtil.getNodeList(atTypeNode, JsonSchema.oneOf);
      oneOfNode.forEach((item: JsonNode) => {
        const itemType = ReaderUtil.getString(item, JsonSchema.type);
        if (itemType == 'string') {
          item[JsonSchema.enum] = [...container.instanceTypeSpecifications];
        } else if (itemType == 'array') {
          const items: JsonNode = ReaderUtil.getNode(item, JsonSchema.items);
          items[JsonSchema.enum] = [...container.instanceTypeSpecifications];
        }
      });
    }
  }
}
