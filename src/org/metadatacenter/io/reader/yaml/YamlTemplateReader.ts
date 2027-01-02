import { readInstanceTypes } from './YamlInstanceTypes';
import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { YamlSourcePolicy } from './YamlSourcePolicy';
import { YamlKeyTracking } from './YamlKeyTracking';
import { applySchemaReaderDefaults } from '../SchemaReaderDefaults';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { ReaderUtil } from '../ReaderUtil';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { YamlTemplateReaderResult } from './YamlTemplateReaderResult';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { YamlTemplateElementReader } from './YamlTemplateElementReader';
import { Template } from '../../../model/cedar/template/Template';
import { YamlContainerArtifactReader } from './YamlContainerArtifactReader';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';

export class YamlTemplateReader extends YamlContainerArtifactReader {
  private readonly elementReader: YamlTemplateElementReader;
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.TEMPLATE;

  private constructor(isCompact: boolean) {
    super(isCompact);
    this.elementReader = YamlTemplateElementReader.getForForm(isCompact);
  }

  public static getStrict(): YamlTemplateReader {
    return new YamlTemplateReader(false);
  }

  /**
   * A reader for the compact form, which omits the model version and the rest of what the system
   * records about an artifact. Asking for it is the only way to read that form.
   */
  public static getStrictForCompact(): YamlTemplateReader {
    return new YamlTemplateReader(true);
  }

  /** The reader of the compact form where `isCompact`, and of the full form otherwise. */
  public static getForForm(isCompact: boolean): YamlTemplateReader {
    return new YamlTemplateReader(isCompact);
  }

  protected override getElementReader(): YamlTemplateElementReader {
    return this.elementReader;
  }

  public readFromString(templateSourceString: string): YamlTemplateReaderResult {
    const templateObject = YamlSourcePolicy.parse(templateSourceString);
    return this.readFromObject(templateObject);
  }

  public readFromObject(sourceObject: JsonNode, topPath: JsonPath = new JsonPath()): YamlTemplateReaderResult {
    return YamlKeyTracking.read(sourceObject, topPath.toPointer(), (templateSourceObject) => {
      YamlTemplateReader.refuseNullAndEmptySchemaValues(templateSourceObject, topPath);
      const parsingResult: YamlArtifactParsingResult = new YamlArtifactParsingResult();
      const template = ModelDrafts.create(() => Template.buildEmptyWithNullValues());

      this.assertSchemaMetadata(templateSourceObject, topPath);
      YamlTemplateReader.refuseEmptyUri(templateSourceObject, YamlKeys.id);
      ReaderUtil.getStandaloneIri(templateSourceObject, YamlKeys.id);
      this.readNonReportableAttributes(template, templateSourceObject, topPath);
      applySchemaReaderDefaults(template, templateSourceObject, topPath, 'yaml');
      this.readAnnotations(template, templateSourceObject, parsingResult, topPath);
      template.instanceTypeSpecifications = readInstanceTypes(templateSourceObject, topPath.toPointer());
      this.readAndValidateChildrenInfo(template, templateSourceObject, parsingResult, topPath);
      const bound = template.requiresExtendedModelVersion();
      this.assertBindingVersion(templateSourceObject, topPath, bound);
      if (bound) {
        if (template.schema_schemaVersion === SchemaVersion.NULL) {
          mutable(template).schema_schemaVersion = SchemaVersion.EXTENDED;
        }
      }

      return new YamlTemplateReaderResult(template, parsingResult, sourceObject);
    });
  }

  protected readNonReportableAttributes(template: Template, templateSourceObject: JsonNode, topPath: JsonPath) {
    super.readNonReportableAttributes(template, templateSourceObject, topPath);
    mutable(template).header = ReaderUtil.getString(templateSourceObject, YamlKeys.header);
    mutable(template).footer = ReaderUtil.getString(templateSourceObject, YamlKeys.footer);
  }
}
