import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { YamlSourcePolicy } from './YamlSourcePolicy';
import { YamlKeyTracking } from './YamlKeyTracking';
import { applySchemaReaderDefaults } from '../SchemaReaderDefaults';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { YamlReaderBehavior } from '../../../behavior/YamlReaderBehavior';
import { TemplateElement } from '../../../model/cedar/element/TemplateElement';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { YamlContainerArtifactReader } from './YamlContainerArtifactReader';
import { YamlTemplateElementReaderResult } from './YamlTemplateElementReaderResult';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { ReaderUtil } from '../ReaderUtil';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';

export class YamlTemplateElementReader extends YamlContainerArtifactReader {
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.TEMPLATE_ELEMENT;

  private constructor(behavior: YamlReaderBehavior, isCompact: boolean = false) {
    super(behavior, isCompact);
  }

  public static getStrict(): YamlTemplateElementReader {
    return new YamlTemplateElementReader(YamlReaderBehavior.STRICT);
  }

  /**
   * A reader for the compact form, which omits the model version and the rest of what the system
   * records about an artifact. Asking for it is the only way to read that form.
   */
  public static getStrictForCompact(): YamlTemplateElementReader {
    return new YamlTemplateElementReader(YamlReaderBehavior.STRICT, true);
  }

  public static getForBehavior(behavior: YamlReaderBehavior, isCompact: boolean = false): YamlTemplateElementReader {
    return new YamlTemplateElementReader(behavior, isCompact);
  }

  protected override getElementReader(): YamlTemplateElementReader {
    return this;
  }

  public readFromString(elementSourceString: string): YamlTemplateElementReaderResult {
    const elementObject = YamlSourcePolicy.parse(elementSourceString);
    return this.readFromObject(elementObject, ChildDeploymentInfo.empty(), new JsonPath());
  }

  public readFromObject(sourceObject: JsonNode, _childInfo: ChildDeploymentInfo, topPath: JsonPath): YamlTemplateElementReaderResult {
    return YamlKeyTracking.read(sourceObject, topPath.toPointer(), (elementSourceObject) => {
      // A nested element is part of a document whose walk has already reached it.
      if (topPath.getLastComponent() === null) {
        YamlTemplateElementReader.refuseNullAndEmptySchemaValues(elementSourceObject, topPath);
      }
      const parsingResult: YamlArtifactParsingResult = new YamlArtifactParsingResult();
      const element = ModelDrafts.create(() => TemplateElement.buildEmptyWithNullValues());

      this.assertSchemaMetadata(elementSourceObject, topPath);
      // A nested element's `id` may be a temporary one the server replaces on a write.
      if (topPath.getLastComponent() === null) {
        YamlTemplateElementReader.refuseEmptyUri(elementSourceObject, YamlKeys.id);
        ReaderUtil.getIdentifier(elementSourceObject, YamlKeys.id);
      }
      this.readNonReportableAttributes(element, elementSourceObject);
      applySchemaReaderDefaults(element, elementSourceObject, topPath, 'yaml');
      this.readAnnotations(element, elementSourceObject, parsingResult, topPath);
      super.readAndValidateChildrenInfo(element, elementSourceObject, parsingResult, topPath);
      const bound = element.requiresExtendedModelVersion();
      this.assertBindingVersion(elementSourceObject, topPath, bound);
      if (bound) {
        if (element.schema_schemaVersion === SchemaVersion.NULL) {
          mutable(element).schema_schemaVersion = SchemaVersion.EXTENDED;
        }
      }

      return new YamlTemplateElementReaderResult(element, parsingResult, sourceObject);
    });
  }

  protected readNonReportableAttributes(element: TemplateElement, elementSourceObject: JsonNode) {
    super.readNonReportableAttributes(element, elementSourceObject);
    const types = elementSourceObject[YamlKeys.instanceType];
    if (types != null && typeof types !== 'string' && (!Array.isArray(types) || types.length === 0))
      throw new Error('Instance types must be an IRI or a nonempty array of IRIs');
    element.instanceTypeSpecifications = Array.isArray(types) ? (types as string[]) : typeof types === 'string' ? [types] : [];
    element.instanceTypeSpecifications.forEach((type) => ReaderUtil.assertStandaloneIri(type, YamlKeys.instanceType));
    mutable(element).skos_prefLabel = ReaderUtil.getString(elementSourceObject, YamlKeys.prefLabel);
    mutable(element).skos_altLabel = YamlTemplateElementReader.readAltLabels(elementSourceObject);
    mutable(element).header = ReaderUtil.getString(elementSourceObject, YamlKeys.header);
    mutable(element).footer = ReaderUtil.getString(elementSourceObject, YamlKeys.footer);
  }
}
