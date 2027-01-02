import { durationKeys } from '../../../policy/DurationPolicy';
import { ModelDrafts, mutable } from '../../../model/cedar/ModelCopies';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { CedarArtifactType, CedarArtifactTypeValues } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { CedarValueConstraintId } from '../../../model/cedar/types/cedar-types/CedarValueConstraintId';
import { SchemaVersion, SchemaVersionValues } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonObjectComparator } from '../../../model/cedar/util/compare/JsonObjectComparator';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { ValueConstraintDatatype } from '../../../model/cedar/value-constraint/ValueConstraintDatatype';
import { ValueConstraintRules } from '../../../model/cedar/value-constraint/ValueConstraintRules';
import { ValueConstraintCodedEntryCodec } from '../../../model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import { readIncludeInactive } from '../../../model/cedar/field/dynamic/controlled-term/value-constraint/IncludeInactive';
import { ReaderUtil } from '../ReaderUtil';
import { JsonAbstractArtifactReader } from './JsonAbstractArtifactReader';
import { JsonValueConstraintReaderResult } from './JsonValueConstraintReaderResult';
import { JsonArtifactShape } from './JsonArtifactShape';

const ALLOWED_ROOT_KEYS: ReadonlySet<string> = new Set([
  JsonSchema.atId,
  JsonSchema.atType,
  JsonSchema.atContext,
  JsonSchema.schemaName,
  JsonSchema.schemaDescription,
  JsonSchema.pavCreatedOn,
  JsonSchema.pavCreatedBy,
  JsonSchema.pavLastUpdatedOn,
  JsonSchema.oslcModifiedBy,
  JsonSchema.pavVersion,
  JsonSchema.biboStatus,
  JsonSchema.schemaVersion,
  JsonSchema.pavPreviousVersion,
  JsonSchema.pavDerivedFrom,
  JsonSchema.schemaIdentifier,
  CedarModel.skosPrefLabel,
  CedarModel.skosAltLabel,
  CedarModel.annotations,
  CedarModel.valueConstraints,
]);

const ALLOWED_TEXT_VC_KEYS: ReadonlySet<string> = new Set([
  CedarModel.datatype,
  CedarModel.minLength,
  CedarModel.maxLength,
  CedarModel.regex,
]);

const ALLOWED_NUMERIC_VC_KEYS: ReadonlySet<string> = new Set([
  CedarModel.datatype,
  CedarModel.unit,
  CedarModel.minValue,
  CedarModel.maxValue,
  CedarModel.decimalPlaces,
]);

const ALLOWED_IRI_VC_KEYS: ReadonlySet<string> = new Set([
  CedarModel.datatype,
  CedarModel.values,
  CedarModel.exclude,
  CedarModel.ValueConstraints.includeInactive,
]);

const ALLOWED_TEMPORAL_VC_KEYS: ReadonlySet<string> = new Set([CedarModel.datatype, 'granularity', 'timezoneEnabled']);

/** A language tag as the value-constraint meta-schema spells it. */
const LANGUAGE_TAG = /^[a-zA-Z]+(-[a-zA-Z0-9]+)*$/;

// A Boolean definition states its datatype alone.
const ALLOWED_BOOLEAN_VC_KEYS: ReadonlySet<string> = new Set([CedarModel.datatype]);

export class JsonValueConstraintReader extends JsonAbstractArtifactReader {
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.VALUE_CONSTRAINT;

  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public static getStrict(): JsonValueConstraintReader {
    return new JsonValueConstraintReader(JsonReaderBehavior.STRICT);
  }

  public static getFebruary2024(): JsonValueConstraintReader {
    return new JsonValueConstraintReader(JsonReaderBehavior.FEBRUARY_2024);
  }

  public static getForBehavior(behavior: JsonReaderBehavior): JsonValueConstraintReader {
    return new JsonValueConstraintReader(behavior);
  }

  public readFromString(sourceString: string): JsonValueConstraintReaderResult {
    const sourceObject = JsonSourcePolicy.parse(sourceString);
    return this.readFromObject(sourceObject);
  }

  public readFromObject(sourceObject: JsonNode, path: JsonPath = new JsonPath()): JsonValueConstraintReaderResult {
    if (sourceObject === null || typeof sourceObject !== 'object' || Array.isArray(sourceObject)) {
      throw new Error('A value constraint must be a JSON object.');
    }

    this.assertDeclaredType(sourceObject, path);
    this.assertSchemaVersion(sourceObject, path);
    this.assertNameAndDescription(sourceObject, path);

    const parsingResult = new JsonArtifactParsingResult();
    const artifact = ModelDrafts.create(() => ValueConstraint.buildEmpty());

    for (const key of Object.keys(sourceObject)) {
      if (!ALLOWED_ROOT_KEYS.has(key)) {
        throw new Error(`Unexpected key "${key}" on standalone value constraint at ${path.add(key).toPointer()}.`);
      }
    }

    // Validate @id when present
    const rawId = Object.hasOwn(sourceObject, JsonSchema.atId) ? sourceObject[JsonSchema.atId] : null;
    if (rawId !== null && rawId !== undefined) {
      if (typeof rawId !== 'string') {
        throw new Error(`Invalid URI at "${JsonSchema.atId}": expected a string.`);
      }
      CedarValueConstraintId.forValue(rawId, JsonSchema.atId);
    }

    super.readNonReportableAttributes(artifact, sourceObject);
    const m = mutable(artifact);
    m.schema_schemaVersion = SchemaVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.schemaVersion));
    m.pav_version = PavVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.pavVersion));
    m.bibo_status = BiboStatus.forJsonStatus(
      Object.hasOwn(sourceObject, JsonSchema.biboStatus) ? sourceObject[JsonSchema.biboStatus] : undefined,
    );
    m.pav_derivedFrom = CedarArtifactId.forValue(ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.pavDerivedFrom, this.lenient));
    m.pav_previousVersion = CedarArtifactId.forValue(
      this.lenient
        ? ReaderUtil.getString(sourceObject, JsonSchema.pavPreviousVersion)
        : ReaderUtil.getStandaloneIri(sourceObject, JsonSchema.pavPreviousVersion),
    );
    m.schema_identifier = ReaderUtil.getString(sourceObject, JsonSchema.schemaIdentifier);
    m.skos_prefLabel = ReaderUtil.getText(sourceObject, CedarModel.skosPrefLabel);
    const altLabels = ReaderUtil.getFilteredTextList(sourceObject, CedarModel.skosAltLabel);
    m.skos_altLabel = altLabels.length > 0 ? altLabels : null;

    // Root defaults matching SchemaReaderDefaults
    if (path.equal(new JsonPath())) {
      if (sourceObject[JsonSchema.pavVersion] == null) m.pav_version = PavVersion.DEFAULT;
      if (sourceObject[JsonSchema.biboStatus] == null) m.bibo_status = BiboStatus.DRAFT;
    }

    // Validate @context, which Java requires to be an object
    const topContextNode: JsonNode = ReaderUtil.getNode(sourceObject, JsonSchema.atContext);
    if (topContextNode === null || typeof topContextNode !== 'object' || Array.isArray(topContextNode)) {
      throw new Error(`A value constraint has a JSON-LD @context object at ${path.add(JsonSchema.atContext).toPointer()}.`);
    }
    for (const [key, value] of Object.entries(topContextNode)) {
      const expected = JsonTemplateFieldContentDynamic.CONTEXT_VERBATIM[key];
      if (typeof expected === 'string' && value !== expected) throw new Error(`Cannot redefine a CEDAR prefix: ${key}`);
      if (expected === undefined && key !== JsonSchema.atLanguage && key !== CedarModel.annotations)
        throw new Error(`Invalid context prefix: ${key}`);
    }
    JsonObjectComparator.compareBothWays(
      parsingResult,
      JsonTemplateFieldContentDynamic.contextFor(topContextNode),
      topContextNode,
      path.add(JsonSchema.atContext),
      this.behavior,
      [JsonSchema.atLanguage, ...JsonArtifactShape.annotationNesting(topContextNode, path)],
    );
    const language: unknown = Object.hasOwn(topContextNode, JsonSchema.atLanguage) ? topContextNode[JsonSchema.atLanguage] : undefined;
    if (language !== undefined && (typeof language !== 'string' || !LANGUAGE_TAG.test(language))) {
      const at = path.add(JsonSchema.atContext, JsonSchema.atLanguage).toPointer();
      throw new Error(`Invalid language ${JSON.stringify(language)} at ${at}; a language is a tag such as "en".`);
    }
    m.language = Language.forValue(language ?? null);

    // Read and strictly validate _valueConstraints
    m.rules = this.readRules(sourceObject, path);
    ValueConstraintRules.assertNoSelfReference(m.rules, rawId ?? null, path.add(CedarModel.valueConstraints));

    this.readAnnotations(artifact, sourceObject, path);

    return new JsonValueConstraintReaderResult(artifact, parsingResult, sourceObject);
  }

  private assertDeclaredType(node: JsonNode, path: JsonPath): void {
    const declared = Object.hasOwn(node, JsonSchema.atType) ? node[JsonSchema.atType] : undefined;
    const types = Array.isArray(declared) ? declared : declared === undefined || declared === null ? [] : [declared];
    if (types.length !== 1 || types[0] !== CedarArtifactTypeValues.VALUE_CONSTRAINT) {
      throw new Error(
        `Unexpected value constraint JSON-LD @type ${JSON.stringify(declared)} at ${path.toString()}. Expected "${CedarArtifactTypeValues.VALUE_CONSTRAINT}".`,
      );
    }
  }

  private assertSchemaVersion(node: JsonNode, path: JsonPath): void {
    const declared = Object.hasOwn(node, JsonSchema.schemaVersion) ? node[JsonSchema.schemaVersion] : undefined;
    if (typeof declared === 'string') {
      SchemaVersion.forValue(declared);
    }
    if (declared !== SchemaVersionValues.EXTENDED) {
      throw new Error(
        `A value constraint requires model version ${SchemaVersionValues.EXTENDED}, got ${declared === undefined || declared === null ? 'none' : JsonSourcePolicy.shown(declared)} at ${path.add(JsonSchema.schemaVersion).toPointer()}.`,
      );
    }
  }

  private assertNameAndDescription(node: JsonNode, path: JsonPath): void {
    const where = path.toPointer() === '' ? '/' : path.toPointer();
    const name: unknown = Object.hasOwn(node, JsonSchema.schemaName) ? node[JsonSchema.schemaName] : undefined;
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(`A value constraint must have a non-empty ${JsonSchema.schemaName} at ${where}.`);
    }
    const description: unknown = Object.hasOwn(node, JsonSchema.schemaDescription) ? node[JsonSchema.schemaDescription] : undefined;
    if (typeof description !== 'string') {
      throw new Error(`A value constraint must state ${JsonSchema.schemaDescription} as a string at ${where}.`);
    }
  }

  private readRules(sourceObject: JsonNode, path: JsonPath): ValueConstraintRules {
    const vcPath = path.add(CedarModel.valueConstraints);
    const vcNode: unknown = Object.hasOwn(sourceObject, CedarModel.valueConstraints)
      ? sourceObject[CedarModel.valueConstraints]
      : undefined;
    if (vcNode === null || typeof vcNode !== 'object' || Array.isArray(vcNode)) {
      throw new Error(`Missing or invalid ${CedarModel.valueConstraints} object at ${vcPath.toPointer()}.`);
    }
    const vc = vcNode as JsonNode;
    const datatype = ValueConstraintDatatype.forValue(
      Object.hasOwn(vc, CedarModel.datatype) ? vc[CedarModel.datatype] : undefined,
      vcPath.add(CedarModel.datatype).toPointer(),
    );
    // Only a coded constraint selects terms, so only a coded constraint can remove some of them.
    if (!datatype.isIri() && Object.hasOwn(vc, CedarModel.exclude)) {
      throw new Error(`"exclude" is permitted only on an IRI value constraint at ${vcPath.add(CedarModel.exclude).toPointer()}.`);
    }

    const allowedKeys = datatype.isBoolean()
      ? ALLOWED_BOOLEAN_VC_KEYS
      : datatype.isDuration()
        ? new Set(['datatype', ...durationKeys])
        : datatype.isText()
          ? ALLOWED_TEXT_VC_KEYS
          : datatype.isNumeric()
            ? ALLOWED_NUMERIC_VC_KEYS
            : datatype.isTemporal()
              ? ALLOWED_TEMPORAL_VC_KEYS
              : ALLOWED_IRI_VC_KEYS;
    for (const key of Object.keys(vc)) {
      if (!allowedKeys.has(key)) {
        throw new Error(`Unexpected key "${key}" in value constraint rules at ${vcPath.add(key).toPointer()}.`);
      }
      if (key !== CedarModel.datatype && vc[key] === null) {
        throw new Error(`Value constraint rule "${key}" must not be null at ${vcPath.add(key).toPointer()}.`);
      }
    }

    if (datatype.isBoolean()) return ModelDrafts.create(() => new ValueConstraintRules({ datatype }));

    if (datatype.isText()) {
      const minLength = ReaderUtil.getJsonJavaIntOrNull(vc, CedarModel.minLength, vcPath);
      const maxLength = ReaderUtil.getJsonJavaIntOrNull(vc, CedarModel.maxLength, vcPath);
      const regex = ReaderUtil.getNonemptyText(vc, CedarModel.regex, vcPath);
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, minLength, maxLength, regex }));
    }

    if (datatype.isNumeric()) {
      const minValue = ReaderUtil.getExactNumber(vc, CedarModel.minValue);
      const maxValue = ReaderUtil.getExactNumber(vc, CedarModel.maxValue);
      const decimalPlaces = ReaderUtil.getJsonJavaIntOrNull(vc, CedarModel.decimalPlaces, vcPath);
      const unit = ReaderUtil.getNonemptyText(vc, CedarModel.unit, vcPath);
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, minValue, maxValue, decimalPlaces, unit }));
    }

    if (datatype.isDuration() || datatype.isTemporal()) {
      const keys = datatype.isDuration() ? durationKeys : ['granularity', 'timezoneEnabled'];
      const entries: Record<string, string | boolean> = {};
      for (const key of keys) {
        if (!Object.hasOwn(vc, key)) continue;
        const value = vc[key];
        const canonical = key === 'inputTimeZone' ? 'timezoneEnabled' : key;
        if (typeof value !== (canonical === 'timezoneEnabled' ? 'boolean' : 'string')) throw new Error('Invalid ' + key);
        if (Object.hasOwn(entries, canonical) && entries[canonical] !== value)
          throw new Error('Conflicting timezoneEnabled and inputTimeZone.');
        entries[canonical] = value as string | boolean;
      }
      return ModelDrafts.create(() => new ValueConstraintRules({ datatype, ...entries }));
    }

    // iri
    const rawValues: unknown = Object.hasOwn(vc, CedarModel.values) ? vc[CedarModel.values] : undefined;
    const values = ValueConstraintCodedEntryCodec.readEntries(rawValues, vcPath.add(CedarModel.values), 'json');
    const exclude = Object.hasOwn(vc, CedarModel.exclude)
      ? ValueConstraintCodedEntryCodec.readExclude(vc[CedarModel.exclude], vcPath.add(CedarModel.exclude), 'json')
      : [];
    const includeInactive = readIncludeInactive(
      Object.hasOwn(vc, CedarModel.ValueConstraints.includeInactive) ? vc[CedarModel.ValueConstraints.includeInactive] : undefined,
      vcPath.add(CedarModel.ValueConstraints.includeInactive).toPointer(),
    );
    return ModelDrafts.create(() => new ValueConstraintRules({ datatype, values, exclude, includeInactive }));
  }
}
