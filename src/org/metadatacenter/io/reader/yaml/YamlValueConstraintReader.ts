import { durationKeys } from '../../../policy/DurationPolicy';
import { ModelDrafts, mutable } from '../../../model/cedar/ModelCopies';
import { YamlSourcePolicy, yamlNumberSpelling } from './YamlSourcePolicy';
import { YamlKeyTracking } from './YamlKeyTracking';
import { YamlReaderBehavior } from '../../../behavior/YamlReaderBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { CedarValueConstraintId } from '../../../model/cedar/types/cedar-types/CedarValueConstraintId';
import { CedarUser } from '../../../model/cedar/types/cedar-types/CedarUser';
import { IsoDate } from '../../../model/cedar/types/wrapped-types/IsoDate';
import { SchemaVersion, SchemaVersionValues } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { SchemaExtensions } from '../../../model/cedar/SchemaExtensions';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { ValueConstraintDatatype } from '../../../model/cedar/value-constraint/ValueConstraintDatatype';
import { ValueConstraintRules } from '../../../model/cedar/value-constraint/ValueConstraintRules';
import { ValueConstraintCodedEntryCodec } from '../../../model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import { readIncludeInactive } from '../../../model/cedar/field/dynamic/controlled-term/value-constraint/IncludeInactive';
import { ReaderUtil } from '../ReaderUtil';
import { YamlAbstractArtifactReader } from './YamlAbstractArtifactReader';
import { YamlValueConstraintReaderResult } from './YamlValueConstraintReaderResult';

const STATUSES: readonly string[] = BiboStatus.values().map((status) => status.getYamlValue() as string);

export class YamlValueConstraintReader extends YamlAbstractArtifactReader {
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.VALUE_CONSTRAINT;

  private constructor(behavior: YamlReaderBehavior, isCompact: boolean = false) {
    super(behavior, isCompact);
  }

  public static getStrict(): YamlValueConstraintReader {
    return new YamlValueConstraintReader(YamlReaderBehavior.STRICT, false);
  }

  /**
   * Reader for compact and minimal authoring YAML forms, which omit `modelVersion` and
   * system lifecycle metadata.
   */
  public static getStrictForCompact(): YamlValueConstraintReader {
    return new YamlValueConstraintReader(YamlReaderBehavior.STRICT, true);
  }

  public static getForBehavior(behavior: YamlReaderBehavior, isCompact: boolean = false): YamlValueConstraintReader {
    return new YamlValueConstraintReader(behavior, isCompact);
  }

  public readFromString(sourceString: string): YamlValueConstraintReaderResult {
    const sourceObject = YamlSourcePolicy.parse(sourceString);
    return this.readFromObject(sourceObject, new JsonPath());
  }

  public readFromObject(sourceObject: JsonNode, topPath: JsonPath = new JsonPath()): YamlValueConstraintReaderResult {
    return YamlKeyTracking.read(sourceObject, topPath.toPointer(), (tracked) => {
      YamlValueConstraintReader.refuseNullAndEmptySchemaValues(tracked, topPath);
      const parsingResult = new YamlArtifactParsingResult();
      const artifact = ModelDrafts.create(() => ValueConstraint.buildEmpty());

      this.assertMetadata(tracked, topPath);

      const m = mutable(artifact);
      m.extensions = ModelDrafts.create(() => SchemaExtensions.fromYaml(tracked));
      ValueConstraint.assertExtensions(artifact.extensions);

      YamlValueConstraintReader.refuseEmptyIdentifier(tracked);
      const rawId = ReaderUtil.getString(tracked, YamlKeys.id);
      if (rawId !== null) {
        m.at_id = CedarValueConstraintId.forValue(rawId, YamlKeys.id).toArtifactId();
      }
      m.schema_name = ReaderUtil.getString(tracked, YamlKeys.name);
      m.schema_description = ReaderUtil.getStringOrEmpty(tracked, YamlKeys.description);
      m.pav_createdBy = CedarUser.forValue(ReaderUtil.getString(tracked, YamlKeys.createdBy));
      m.pav_createdOn = IsoDate.forValue(ReaderUtil.getString(tracked, YamlKeys.createdOn));
      m.oslc_modifiedBy = CedarUser.forValue(ReaderUtil.getString(tracked, YamlKeys.modifiedBy));
      m.pav_lastUpdatedOn = IsoDate.forValue(ReaderUtil.getString(tracked, YamlKeys.modifiedOn));
      const modelVersion = ReaderUtil.getString(tracked, YamlKeys.modelVersion);
      m.schema_schemaVersion = modelVersion === null ? SchemaVersion.EXTENDED : SchemaVersion.forValue(modelVersion);
      m.pav_version = PavVersion.forValue(ReaderUtil.getString(tracked, YamlKeys.version));
      m.bibo_status = BiboStatus.forYamlValue(ReaderUtil.getString(tracked, YamlKeys.status));
      if (!this.behavior.useWarningForKnownIssues()) {
        YamlValueConstraintReader.refuseEmptyUri(tracked, YamlKeys.derivedFrom);
      }
      m.pav_derivedFrom = CedarArtifactId.forValue(
        ReaderUtil.getArtifactIdentifier(tracked, YamlKeys.derivedFrom, this.behavior.useWarningForKnownIssues()),
      );
      YamlValueConstraintReader.refuseEmptyUri(tracked, YamlKeys.previousVersion);
      m.pav_previousVersion = CedarArtifactId.forValue(ReaderUtil.getIdentifier(tracked, YamlKeys.previousVersion));
      m.schema_identifier = ReaderUtil.getString(tracked, YamlKeys.identifier);
      m.skos_prefLabel = ReaderUtil.getString(tracked, YamlKeys.prefLabel);
      const altLabels = YamlValueConstraintReader.readAltLabels(tracked);
      m.skos_altLabel = altLabels.length > 0 ? altLabels : null;
      m.language = Language.forValue(ReaderUtil.getString(tracked, YamlKeys.language));

      if (topPath.equal(new JsonPath())) {
        if (tracked[YamlKeys.version] == null) m.pav_version = PavVersion.DEFAULT;
        if (tracked[YamlKeys.status] == null || tracked[YamlKeys.status] === '') m.bibo_status = BiboStatus.DRAFT;
      }

      m.rules = this.readRules(tracked, topPath);
      this.readAnnotations(artifact, tracked, parsingResult, topPath);

      return new YamlValueConstraintReaderResult(artifact, parsingResult, sourceObject);
    });
  }

  private assertMetadata(source: JsonNode, topPath: JsonPath): void {
    const path = topPath.toPointer();
    const isRoot = path === '';
    YamlValueConstraintReader.assertType(source, YamlArtifactType.VALUE_CONSTRAINT, 'A value constraint');

    if (isRoot && !this.isCompact && !Object.hasOwn(source, YamlKeys.modelVersion)) {
      throw new Error(
        `No ${YamlKeys.modelVersion} present. A document without one is the compact or minimal form, which a compact reader has to be asked for.`,
      );
    }
    if (Object.hasOwn(source, YamlKeys.modelVersion)) {
      YamlValueConstraintReader.assertText(source, YamlKeys.modelVersion, path);
      if (source[YamlKeys.modelVersion] !== SchemaVersionValues.EXTENDED) {
        throw new Error(
          `Invalid ${YamlKeys.modelVersion} "${source[YamlKeys.modelVersion]}" at ${path}/${YamlKeys.modelVersion}. A value constraint requires model version "${SchemaVersionValues.EXTENDED}".`,
        );
      }
    }

    YamlValueConstraintReader.readName(source, path, 'A value constraint');
    [YamlKeys.description, YamlKeys.identifier, YamlKeys.language, YamlKeys.createdOn, YamlKeys.modifiedOn, YamlKeys.prefLabel].forEach(
      (key) => YamlValueConstraintReader.assertText(source, key, path),
    );
    [YamlKeys.createdBy, YamlKeys.modifiedBy].forEach((key) =>
      YamlValueConstraintReader.refuseEmptyIdentifier(source, key, `${path}/${key}`.slice(1)),
    );
    YamlValueConstraintReader.assertText(source, YamlKeys.status, path);
    const status = source[YamlKeys.status];
    if (Object.hasOwn(source, YamlKeys.status) && status !== '' && !STATUSES.includes(status as string)) {
      throw new Error(`Invalid ${YamlKeys.status} "${status}" at ${path}/${YamlKeys.status}. A status is one of ${STATUSES.join(', ')}.`);
    }
    const altLabels: unknown = source[YamlKeys.altLabels];
    if (Array.isArray(altLabels)) {
      const empty = altLabels.indexOf('');
      if (empty >= 0) {
        throw new Error(`Expected a non-empty string at ${path}/${YamlKeys.altLabels}[${empty}].`);
      }
    }
  }

  private readRules(source: JsonNode, path: JsonPath): ValueConstraintRules {
    const datatype = ValueConstraintDatatype.forValue(
      Object.hasOwn(source, YamlKeys.datatype) ? source[YamlKeys.datatype] : undefined,
      path.add(YamlKeys.datatype).toPointer(),
    );
    // Only a coded constraint selects terms, so only a coded constraint can remove some of them.
    if (!datatype.isIri() && YamlKeyTracking.hasExtension(source, YamlKeys.exclude)) {
      throw new Error(`"exclude" is permitted only on an IRI value constraint at ${path.add(YamlKeys.exclude).toPointer()}.`);
    }

    // A Boolean definition reads no key beyond its datatype, so the key tracking refuses any other.
    if (datatype.isBoolean()) return ModelDrafts.create(() => new ValueConstraintRules({ datatype }));

    if (datatype.isText()) {
      const minLength = ReaderUtil.getJavaIntOrNull(source, YamlKeys.minLength, path, yamlNumberSpelling(source, YamlKeys.minLength));
      const maxLength = ReaderUtil.getJavaIntOrNull(source, YamlKeys.maxLength, path, yamlNumberSpelling(source, YamlKeys.maxLength));
      const regex = ReaderUtil.getText(source, YamlKeys.regex);
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, minLength, maxLength, regex }));
    }

    if (datatype.isNumeric()) {
      const minValue = ReaderUtil.getExactNumber(source, YamlKeys.minValue);
      const maxValue = ReaderUtil.getExactNumber(source, YamlKeys.maxValue);
      const decimalPlaces = ReaderUtil.getJavaIntOrNull(
        source,
        YamlKeys.decimalPlaces,
        path,
        yamlNumberSpelling(source, YamlKeys.decimalPlaces),
      );
      const unit = ReaderUtil.getText(source, YamlKeys.unit);
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, minValue, maxValue, decimalPlaces, unit }));
    }

    if (datatype.isDuration() || datatype.isTemporal()) {
      const clockTemporal = datatype === ValueConstraintDatatype.TIME || datatype === ValueConstraintDatatype.DATETIME;
      const allowTimeZoneAlias = clockTemporal && Object.hasOwn(source, 'granularity');
      const keys = datatype.isDuration()
        ? durationKeys
        : allowTimeZoneAlias
          ? ['granularity', 'timezoneEnabled', 'inputTimeZone']
          : ['granularity', 'timezoneEnabled'];
      const entries: Record<string, string | boolean> = {};
      for (const key of keys) {
        if (!Object.hasOwn(source, key)) continue;
        const value = source[key];
        const canonical = key === 'inputTimeZone' ? 'timezoneEnabled' : key;
        if (typeof value !== (canonical === 'timezoneEnabled' ? 'boolean' : 'string')) throw new Error('Invalid ' + key);
        if (Object.hasOwn(entries, canonical) && entries[canonical] !== value)
          throw new Error('Conflicting timezoneEnabled and inputTimeZone.');
        entries[canonical] = value as string | boolean;
      }
      if (!datatype.isDuration() && !allowTimeZoneAlias && Object.hasOwn(source, 'inputTimeZone')) {
        throw new Error(`Unexpected key "inputTimeZone" in value constraint rules at ${path.add('inputTimeZone').toPointer()}.`);
      }
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, ...entries }));
    }

    const rawValues: unknown = Object.hasOwn(source, YamlKeys.values) ? source[YamlKeys.values] : undefined;
    const values = ValueConstraintCodedEntryCodec.readEntries(rawValues, path.add(YamlKeys.values), 'yaml');
    const exclude = YamlKeyTracking.hasExtension(source, YamlKeys.exclude)
      ? ValueConstraintCodedEntryCodec.readExclude(source[YamlKeys.exclude], path.add(YamlKeys.exclude), 'yaml')
      : [];
    // Read only on an IRI definition, so key tracking refuses the key on every other datatype.
    const includeInactive = YamlKeyTracking.hasExtension(source, YamlKeys.Controlled.includeInactive)
      ? readIncludeInactive(source[YamlKeys.Controlled.includeInactive], path.add(YamlKeys.Controlled.includeInactive).toPointer())
      : false;
    return ModelDrafts.create(() => new ValueConstraintRules({ datatype, values, exclude, includeInactive }));
  }
}
