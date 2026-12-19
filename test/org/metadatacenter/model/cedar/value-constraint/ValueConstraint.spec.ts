import { Worker } from 'node:worker_threads';
import {
  BiboStatus,
  BioportalTermType,
  CedarArtifactType,
  CedarBuilders,
  CedarJsonReaders,
  CedarReaders,
  CedarValueConstraintId,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermOntologyBuilder,
  ControlledTermValueSetBuilder,
  ControlledTermVersion,
  FieldValuePolicy,
  Iri,
  JsonNode,
  JsonValueConstraintReader,
  JsonValueConstraintWriter,
  Language,
  MapValueConstraintRegistry,
  NumberType,
  REGEX_WORKER_SOURCE,
  RegexChecks,
  RegexPolicy,
  RegexWorker,
  RoundTrip,
  SchemaVersion,
  TemplateValueValidator,
  ValueConstraint,
  ValueConstraintDatatype,
  ValueConstraintReference,
  ValueConstraintRegistry,
  ValueConstraintResolutionError,
  ValueConstraintResolver,
  ValueConstraintUpdateError,
  ValueConstraintVerificationError,
  YamlValueConstraintReader,
  YamlValueConstraintWriter,
} from '../../../../../../src/index';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';

// Run the same isolated expression worker used in the browser; no synchronous regex fallback.
function regexWorker(): RegexWorker {
  const worker = new Worker(
    `const { parentPort } = require('node:worker_threads');
     globalThis.postMessage = (data) => parentPort.postMessage(data);
     parentPort.on('message', (data) => globalThis.onmessage({data}));\n${REGEX_WORKER_SOURCE}`,
    { eval: true },
  );
  const adapter: RegexWorker = {
    onmessage: null,
    onerror: null,
    postMessage: (value) => worker.postMessage(value),
    terminate: () => {
      void worker.terminate();
    },
  };
  worker.on('message', (data) => adapter.onmessage?.({ data }));
  worker.on('error', () => adapter.onerror?.());
  return adapter;
}

function withRegexWorker<T>(fn: () => T): Promise<T> {
  return RegexChecks.validate(fn, new RegexPolicy({ workerFactory: regexWorker }));
}

const TEXT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000001';
const NUMERIC_VC_ID = 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000002';
const BRANCH_VC_ID = 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000003';
const UNKNOWN_VC_ID = 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000099';
const FIELD_ID_1 = 'https://repo.metadatacenter.org/template-fields/30000000-0000-4000-8000-000000000001';
const FIELD_ID_2 = 'https://repo.metadatacenter.org/template-fields/30000000-0000-4000-8000-000000000002';
const FIELD_ID_3 = 'https://repo.metadatacenter.org/template-fields/30000000-0000-4000-8000-000000000003';
const FIELD_ID_4 = 'https://repo.metadatacenter.org/template-fields/30000000-0000-4000-8000-000000000004';
const PIN_HASH = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

function asObject(value: unknown, label: string = 'object'): JsonNode {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected ${label} to be a JSON object.`);
  }
  return value as JsonNode;
}

function asObjectArray(value: unknown, label: string = 'array'): JsonNode[] {
  if (!Array.isArray(value)) {
    throw new Error(`Expected ${label} to be an array.`);
  }
  return value.map((item, idx) => asObject(item, `${label}[${idx}]`));
}

function fieldValueConstraints(node: JsonNode): JsonNode {
  return asObject(node._valueConstraints, '_valueConstraints');
}

function buildSpecimenDefinition(status: BiboStatus = BiboStatus.PUBLISHED, version: string = '1.2.2'): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(TEXT_VC_ID)
    .withSchemaName('Specimen identifier')
    .withSchemaDescription('Study specimen codes begin with SP- and contain 3 to 13 uppercase letters or digits after the prefix.')
    .withStatus(status)
    .withVersion(version)
    .withDatatype(ValueConstraintDatatype.STRING)
    .withMinLength(6)
    .withMaxLength(16)
    .withRegex('^SP-[A-Z0-9]+$')
    .build();
}

function buildPercentageDefinition(status: BiboStatus = BiboStatus.PUBLISHED, version: string = '1.3.3'): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(NUMERIC_VC_ID)
    .withSchemaName('Percentage to one decimal place')
    .withSchemaDescription('Percentage from zero through one hundred.')
    .withStatus(status)
    .withVersion(version)
    .withDatatype(NumberType.DECIMAL)
    .withUnit('%')
    .withMinValue(0)
    .withMaxValue(100)
    .withDecimalPlaces(1)
    .build();
}

function buildBranchDefinition(status: BiboStatus = BiboStatus.PUBLISHED, version: string = '1.0.0'): ValueConstraint {
  const branch = new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withName('epithelial cell')
    .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000066'))
    .withMaxDepth(0)
    .withSourceSystem('bioportal')
    .withVersion(new ControlledTermVersion(PIN_HASH, '2026-07-01', '2026-07-01'))
    .build();

  return CedarBuilders.valueConstraintBuilder()
    .withAtId(BRANCH_VC_ID)
    .withSchemaName('Epithelial cell types')
    .withSchemaDescription('Cell Ontology branch used for epithelial cell typing.')
    .withStatus(status)
    .withVersion(version)
    .withDatatype(ValueConstraintDatatype.IRI)
    .addBranch(branch)
    .build();
}

describe('First-class value constraints (VC01-VC06, VC10)', () => {
  const jsonWriters = CedarWriters.json().getStrict();
  const yamlWriters = CedarWriters.yaml().getStrict();
  const jsonReaders = CedarReaders.json().getStrict();
  const yamlReaders = CedarReaders.yaml().getStrict();
  const compactYamlReaders = CedarReaders.yaml().getStrictForCompact();

  describe('VC01: ordinary 1.6.0 fields remain byte-compatible', () => {
    it('keeps ordinary inline text, numeric, controlled-term, and unconstrained fields at 1.6.0 without _valueConstraintRef', () => {
      const inlineText = CedarBuilders.textFieldBuilder()
        .withAtId(FIELD_ID_1)
        .withSchemaName('Specimen ID at collection')
        .withSchemaDescription('Enter the identifier on the collection tube.')
        .withMinLength(6)
        .withMaxLength(16)
        .withRegex('^SP-[A-Z0-9]+$')
        .build();

      const jsonNode = jsonWriters.getFieldWriterForField(inlineText).getAsJsonNode(inlineText);
      expect(jsonNode['schema:schemaVersion']).toBe('1.6.0');
      expect(Object.hasOwn(jsonNode, '_valueConstraintRef')).toBe(false);

      const yamlStr = yamlWriters.getFieldWriterForField(inlineText).getAsYamlString(inlineText);
      const parsedYaml = YamlSourcePolicy.parse(yamlStr);
      expect(parsedYaml.modelVersion).toBe('1.6.0');
      expect(Object.hasOwn(parsedYaml, 'constraint')).toBe(false);
      expect(parsedYaml.minLength).toBe(6);

      const unconstrained = CedarBuilders.textFieldBuilder()
        .withSchemaName('Notes')
        .withSchemaDescription('Free notes.')
        .build();
      expect(unconstrained.hasValueConstraintRef()).toBe(false);
      expect(unconstrained.isUnresolvedValueConstraint()).toBe(false);
      expect(jsonWriters.getFieldWriterForField(unconstrained).getAsJsonNode(unconstrained)['schema:schemaVersion']).toBe('1.6.0');
    });
  });

  describe('Standalone ValueConstraint models, builders, cloning, equality, and all serialization forms', () => {
    it('supports text, numeric, and coded branch definitions across JSON, full YAML, compact YAML, and minimal YAML', () => {
      const definitions = [buildSpecimenDefinition(), buildPercentageDefinition(), buildBranchDefinition()];
      const jsonWriter: JsonValueConstraintWriter = jsonWriters.getValueConstraintWriter();
      const yamlWriter: YamlValueConstraintWriter = yamlWriters.getValueConstraintWriter();
      const jsonReader: JsonValueConstraintReader = jsonReaders.getValueConstraintReader();
      const yamlReader: YamlValueConstraintReader = yamlReaders.getValueConstraintReader();
      const compactReader: YamlValueConstraintReader = compactYamlReaders.getValueConstraintReader();

      for (const def of definitions) {
        expect(Object.isFrozen(def)).toBe(true);
        expect(Object.isFrozen(def.rules)).toBe(true);
        expect(def.cedarArtifactType).toBe(CedarArtifactType.VALUE_CONSTRAINT);
        expect(def.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
        expect(def.isPublished()).toBe(true);
        expect(TemplateValueValidator.validate(def).canSave).toBe(true);

        // Clone & equality
        const cloned = def.clone();
        expect(cloned).not.toBe(def);
        expect(cloned.equals(def)).toBe(true);
        const renamed = def.withChanges({ schema_name: 'Renamed definition' });
        expect(renamed.equals(def)).toBe(false);
        expect(def.schema_name).not.toBe('Renamed definition');

        // JSON round trip + type detection + RoundTrip.compare
        const jsonString = jsonWriter.getAsJsonString(def);
        expect(CedarJsonReaders.detectArtifactType(jsonString)).toBe(CedarArtifactType.VALUE_CONSTRAINT);
        expect(jsonReaders.getReaderForArtifactType(CedarArtifactType.VALUE_CONSTRAINT)).toBeInstanceOf(JsonValueConstraintReader);
        expect(jsonWriters.getWriterForArtifact(def)).toBeInstanceOf(JsonValueConstraintWriter);

        const jsonResult = jsonReader.readFromString(jsonString);
        expect(jsonResult.parsingResult.getBlueprintComparisonErrorCount()).toBe(0);
        expect(jsonResult.valueConstraint.equals(def)).toBe(true);
        const rtCompare = RoundTrip.compare(jsonResult, jsonWriter);
        expect(rtCompare.getBlueprintComparisonErrorCount()).toBe(0);

        // Full YAML round trip
        const fullYaml = yamlWriter.getAsYamlString(def, false);
        const parsedFullYaml = YamlSourcePolicy.parse(fullYaml);
        expect(parsedFullYaml.type).toBe('value-constraint');
        expect(parsedFullYaml.modelVersion).toBe('1.7.0');
        expect(parsedFullYaml.status).toBe('published');
        const yamlResult = yamlReader.readFromString(fullYaml);
        expect(yamlResult.valueConstraint.equals(def)).toBe(true);

        // Compact YAML omits lifecycle/modelVersion but retains root id
        const compactYaml = yamlWriter.getAsYamlString(def, true);
        const parsedCompact = YamlSourcePolicy.parse(compactYaml);
        expect(parsedCompact.id).toBe(def.at_id.getValue());
        expect(Object.hasOwn(parsedCompact, 'modelVersion')).toBe(false);
        expect(Object.hasOwn(parsedCompact, 'version')).toBe(false);
        expect(Object.hasOwn(parsedCompact, 'status')).toBe(false);
        expect(() => yamlReader.readFromString(compactYaml)).toThrow(/modelVersion/);
        const compactResult = compactReader.readFromString(compactYaml);
        expect(compactResult.valueConstraint.rules.equals(def.rules)).toBe(true);

        // Minimal YAML omits root id, status, version, modelVersion
        const minimalYaml = yamlWriter.getAsMinimalYamlString(def);
        const parsedMinimal = YamlSourcePolicy.parse(minimalYaml);
        expect(Object.hasOwn(parsedMinimal, 'id')).toBe(false);
        expect(Object.hasOwn(parsedMinimal, 'modelVersion')).toBe(false);
        const minimalResult = compactReader.readFromString(minimalYaml);
        expect(minimalResult.valueConstraint.rules.equals(def.rules)).toBe(true);
        expect(minimalResult.valueConstraint.schema_name).toBe(def.schema_name);
      }
    });

    it('preserves mixed coded source kinds (ontology, class, branch), finite depths, pins, and quoted dates', () => {
      const ontology = new ControlledTermOntologyBuilder()
        .withAcronym('OBI')
        .withName('Ontology for Biomedical Investigations')
        .withUri(new Iri('https://data.bioontology.org/ontologies/OBI'))
        .withIri(new Iri('http://purl.obolibrary.org/obo/obi.owl'))
        .withSourceSystem('ols')
        .withNumTerms(4200)
        .withVersion(new ControlledTermVersion(PIN_HASH, '2026-07-01', '2026-07-01'))
        .build();
      const cls = new ControlledTermClassBuilder()
        .withSource('CL')
        .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000540'))
        .withType(BioportalTermType.ONTOLOGY_CLASS)
        .withPrefLabel('neuron')
        .withLabel('Neuron (display)')
        .withSourceSystem('bioportal')
        .build();
      const branch = new ControlledTermBranchBuilder()
        .withSource('Cell Ontology')
        .withAcronym('CL')
        .withName('epithelial cell')
        .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000066'))
        .withMaxDepth(2)
        .withSourceSystem('bioportal')
        .withVersion(new ControlledTermVersion(PIN_HASH, '2026-07-01', '2026-07-01'))
        .build();

      const mixed = CedarBuilders.valueConstraintBuilder()
        .withAtId(BRANCH_VC_ID)
        .withSchemaName('Mixed coded sources')
        .withSchemaDescription('All three flat coded source kinds.')
        .withStatus(BiboStatus.PUBLISHED)
        .withVersion('2.0.0')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addOntology(ontology)
        .addClass(cls)
        .addBranch(branch)
        .build();

      const jsonStr = jsonWriters.getValueConstraintWriter().getAsJsonString(mixed);
      const fromJson = jsonReaders.getValueConstraintReader().readFromString(jsonStr).valueConstraint;
      expect(fromJson.equals(mixed)).toBe(true);
      expect(fromJson.rules.ontologies).toHaveLength(1);
      expect(fromJson.rules.classes).toHaveLength(1);
      expect(fromJson.rules.classes[0].label).toBe('Neuron (display)');
      expect(fromJson.rules.branches[0].maxDepth).toBe(2);

      const yamlStr = yamlWriters.getValueConstraintWriter().getAsYamlString(mixed);
      expect(yamlStr).toContain('effectiveDate: "2026-07-01"');
      expect(yamlStr).toContain('declaredVersion: "2026-07-01"');
      const fromYaml = yamlReaders.getValueConstraintReader().readFromString(yamlStr).valueConstraint;
      expect(fromYaml.equals(mixed)).toBe(true);
    });
  });

  describe('VC02, VC03, VC04/05: bound fields, exact resolution, projection, and policy parity', () => {
    const textDef = buildSpecimenDefinition();
    const numericDef = buildPercentageDefinition();
    const branchDef = buildBranchDefinition();
    let registry: ReturnType<typeof ValueConstraintResolver.registryFrom>;
    beforeEach(() => {
      registry = ValueConstraintResolver.registryFrom([textDef, numericDef, branchDef]);
    });

    it('VC02: binds two differently worded text fields to one exact revision with independent defaults and language', async () => {
      const collectionYaml = [
        'type: text-field',
        'language: en',
        'name: Specimen ID at collection',
        'description: Enter the identifier on the collection tube.',
        'constraint:',
        `  id: ${TEXT_VC_ID}`,
        '  version: 1.2.2',
        `id: ${FIELD_ID_1}`,
        'status: draft',
        'version: 0.0.1',
        'modelVersion: 1.7.0',
      ].join('\n');

      const receiptYaml = [
        'type: text-field',
        'language: fr',
        'name: Identifiant du spécimen à la réception',
        'description: Transcrire l identifiant vu par le laboratoire.',
        'constraint:',
        `  id: ${TEXT_VC_ID}`,
        '  version: 1.2.2',
        `id: ${FIELD_ID_4}`,
        'status: draft',
        'version: 0.0.1',
        'modelVersion: 1.7.0',
        'default: SP-A12',
      ].join('\n');

      const unresolvedCollection = yamlReaders.getTemplateFieldReader().readFromString(collectionYaml).field;
      expect(unresolvedCollection.hasValueConstraintRef()).toBe(true);
      expect(unresolvedCollection.isUnresolvedValueConstraint()).toBe(true);
      // Unresolved field refuses executable JSON conversion
      expect(() => jsonWriters.getFieldWriterForField(unresolvedCollection).getAsJsonNode(unresolvedCollection)).toThrow(/unresolved/i);
      // Unresolved field fails model validation
      expect(TemplateValueValidator.validate(unresolvedCollection).canSave).toBe(false);

      const resolvedCollection = ValueConstraintResolver.resolveField(unresolvedCollection, registry);
      const unresolvedReceipt = yamlReaders.getTemplateFieldReader().readFromString(receiptYaml).field;
      const resolvedReceipt = ValueConstraintResolver.resolveField(unresolvedReceipt, registry);

      expect(resolvedCollection.isUnresolvedValueConstraint()).toBe(false);
      expect(resolvedCollection.schema_name).toBe('Specimen ID at collection');
      expect(resolvedCollection.language).toStrictEqual(Language.forValue('en'));
      expect(resolvedReceipt.schema_name).toBe('Identifiant du spécimen à la réception');
      expect(resolvedReceipt.language).toStrictEqual(Language.forValue('fr'));

      const collectionJson = jsonWriters.getFieldWriterForField(resolvedCollection).getAsJsonNode(resolvedCollection);
      const receiptJson = jsonWriters.getFieldWriterForField(resolvedReceipt).getAsJsonNode(resolvedReceipt);

      expect(collectionJson['schema:schemaVersion']).toBe('1.7.0');
      expect(collectionJson._valueConstraintRef).toEqual({ id: TEXT_VC_ID, version: '1.2.2' });
      expect(collectionJson._valueConstraints).toMatchObject({
        minLength: 6,
        maxLength: 16,
        regex: '^SP-[A-Z0-9]+$',
        requiredValue: false,
      });
      expect(fieldValueConstraints(collectionJson).defaultValue).toBeUndefined();
      expect(fieldValueConstraints(receiptJson).defaultValue).toBe('SP-A12');

      // JSON -> YAML round trip preserves constraint pair and omits inline rules
      const reReadJson = jsonReaders.getTemplateFieldReader().readFromObject(receiptJson).field;
      expect(reReadJson.valueConstraintRef?.equals(ValueConstraintReference.of(TEXT_VC_ID, '1.2.2'))).toBe(true);
      expect(reReadJson.isUnresolvedValueConstraint()).toBe(false);
      const emittedYaml = yamlWriters.getFieldWriterForField(reReadJson).getAsYamlString(reReadJson);
      const parsedEmitted = YamlSourcePolicy.parse(emittedYaml);
      expect(parsedEmitted.constraint).toEqual({ id: TEXT_VC_ID, version: '1.2.2' });
      expect(parsedEmitted.default).toBe('SP-A12');
      expect(parsedEmitted.modelVersion).toBe('1.7.0');
      expect(Object.hasOwn(parsedEmitted, 'minLength')).toBe(false);
      expect(Object.hasOwn(parsedEmitted, 'regex')).toBe(false);

      // Compact YAML preserves nested constraint.version even when outer version/modelVersion are removed
      const compactYaml = yamlWriters.getFieldWriterForField(reReadJson).getAsYamlString(reReadJson, true);
      const parsedCompact = YamlSourcePolicy.parse(compactYaml);
      expect(parsedCompact.constraint).toEqual({ id: TEXT_VC_ID, version: '1.2.2' });
      expect(Object.hasOwn(parsedCompact, 'modelVersion')).toBe(false);
      expect(Object.hasOwn(parsedCompact, 'version')).toBe(false);

      // Validation policy matches inline behavior on SP-A12, SP-A1, SP-a12 via isolated async regex worker
      const outsidePending = TemplateValueValidator.validate(textDef);
      expect(outsidePending.canSave).toBe(true);
      expect(outsidePending.isValid).toBe(false);
      expect(outsidePending.findings.map((f) => f.code)).toContain('regexPending');

      const [validSummary, validFindings, shortFindings, lowerFindings] = await withRegexWorker(() => [
        TemplateValueValidator.validate(textDef),
        FieldValuePolicy.validate(collectionJson, 'SP-A12'),
        FieldValuePolicy.validate(collectionJson, 'SP-A1'),
        FieldValuePolicy.validate(collectionJson, 'SP-a12'),
      ] as const);
      expect(validSummary.canSave).toBe(true);
      expect(validSummary.isValid).toBe(true);
      expect(validFindings).toEqual([]);
      expect(shortFindings.map((f) => f.code)).toContain('minLength');
      expect(lowerFindings.map((f) => f.code)).toContain('regex');
    });

    it('VC03: projects numeric datatype, unit, bounds, and precision and matches numeric policy', () => {
      const boundNumeric = CedarBuilders.numericFieldBuilder()
        .withAtId(FIELD_ID_2)
        .withSchemaName('Cell viability after thawing')
        .withSchemaDescription('Report viable cells as a percentage.')
        .withBoundValueConstraint(numericDef)
        .build();

      const jsonNode = jsonWriters.getFieldWriterForField(boundNumeric).getAsJsonNode(boundNumeric);
      expect(jsonNode['schema:schemaVersion']).toBe('1.7.0');
      expect(jsonNode._valueConstraintRef).toEqual({ id: NUMERIC_VC_ID, version: '1.3.3' });
      expect(jsonNode._valueConstraints).toMatchObject({
        numberType: 'xsd:decimal',
        minValue: 0,
        maxValue: 100,
        decimalPlace: 1,
        unitOfMeasure: '%',
        requiredValue: false,
      });

      // YAML round trip and resolution
      const yamlStr = yamlWriters.getFieldWriterForField(boundNumeric).getAsYamlString(boundNumeric);
      const parsedYaml = YamlSourcePolicy.parse(yamlStr);
      expect(parsedYaml.constraint).toEqual({ id: NUMERIC_VC_ID, version: '1.3.3' });
      expect(Object.hasOwn(parsedYaml, 'unit')).toBe(false);
      expect(Object.hasOwn(parsedYaml, 'decimalPlaces')).toBe(false);

      const resolved = ValueConstraintResolver.resolveField(yamlReaders.getTemplateFieldReader().readFromString(yamlStr).field, registry);
      expect(jsonWriters.getFieldWriterForField(resolved).getAsJsonNode(resolved)._valueConstraints).toEqual(jsonNode._valueConstraints);

      // Numeric boundary and precision checks
      expect(FieldValuePolicy.validate(jsonNode, '0')).toEqual([]);
      expect(FieldValuePolicy.validate(jsonNode, '100')).toEqual([]);
      expect(FieldValuePolicy.validate(jsonNode, '-0.1').map((f) => f.code)).toContain('minValue');
      expect(FieldValuePolicy.validate(jsonNode, '100.1').map((f) => f.code)).toContain('maxValue');
      expect(FieldValuePolicy.validate(jsonNode, '50.12').map((f) => f.code)).toContain('decimalPlace');

      // Invalid default on bound numeric YAML rejected during resolution
      const badDefaultYaml = [
        'type: numeric-field',
        'name: Bad default viability',
        'constraint:',
        `  id: ${NUMERIC_VC_ID}`,
        '  version: 1.3.3',
        'modelVersion: 1.7.0',
        'default: 150',
      ].join('\n');
      const unresolvedBad = yamlReaders.getTemplateFieldReader().readFromString(badDefaultYaml).field;
      expect(() => ValueConstraintResolver.resolveField(unresolvedBad, registry)).toThrow(ValueConstraintResolutionError);
    });

    it('VC04/VC05: projects pinned coded branch onto controlled-term field with all four legacy arrays and version pin', () => {
      const boundBranch = CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID_3)
        .withSchemaName('Cell type')
        .withSchemaDescription('Identify the epithelial cell type observed in the specimen.')
        .withBoundValueConstraint(branchDef)
        .build();

      const jsonNode = jsonWriters.getFieldWriterForField(boundBranch).getAsJsonNode(boundBranch);
      expect(jsonNode['schema:schemaVersion']).toBe('1.7.0');
      expect(jsonNode._valueConstraintRef).toEqual({ id: BRANCH_VC_ID, version: '1.0.0' });
      expect(jsonNode._valueConstraints).toMatchObject({
        requiredValue: false,
        ontologies: [],
        classes: [],
        valueSets: [],
        branches: [
          {
            uri: 'http://purl.obolibrary.org/obo/CL_0000066',
            source: 'Cell Ontology',
            acronym: 'CL',
            name: 'epithelial cell',
            maxDepth: 0,
            sourceSystem: 'bioportal',
            version: {
              id: PIN_HASH,
              effectiveDate: '2026-07-01',
              declaredVersion: '2026-07-01',
            },
          },
        ],
      });

      const yamlStr = yamlWriters.getFieldWriterForField(boundBranch).getAsYamlString(boundBranch);
      const parsedYaml = YamlSourcePolicy.parse(yamlStr);
      expect(parsedYaml.constraint).toEqual({ id: BRANCH_VC_ID, version: '1.0.0' });
      expect(Object.hasOwn(parsedYaml, 'values')).toBe(false);
      expect(Object.hasOwn(parsedYaml, 'datatype')).toBe(false);

      const resolved = ValueConstraintResolver.resolveField(yamlReaders.getTemplateFieldReader().readFromString(yamlStr).field, registry);
      ValueConstraintResolver.verifyFieldProjection(resolved, registry);
    });
  });

  describe('VC06 & negative matrix: schema, rules, resolve, and composition refusals', () => {
    const textDef = buildSpecimenDefinition();
    const numericDef = buildPercentageDefinition();
    const branchDef = buildBranchDefinition();
    const draftDef = buildSpecimenDefinition(BiboStatus.DRAFT, '0.0.1');
    let registry: ReturnType<typeof ValueConstraintResolver.registryFrom>;
    beforeEach(() => {
      registry = ValueConstraintResolver.registryFrom([textDef, numericDef, branchDef, draftDef]);
    });

    it('rejects all standalone definition schema and rule violations', async () => {
      const baseTextJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(textDef);
      const baseNumericJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(numericDef);
      const baseBranchJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(branchDef);
      const reader = jsonReaders.getValueConstraintReader();

      // definition-field-flag
      const withRequired = structuredClone(baseTextJson);
      fieldValueConstraints(withRequired).requiredValue = true;
      expect(() => reader.readFromObject(withRequired)).toThrow(/requiredValue/);

      // definition-default
      const withDefault = structuredClone(baseTextJson);
      fieldValueConstraints(withDefault).defaultValue = 'SP-A12';
      expect(() => reader.readFromObject(withDefault)).toThrow(/defaultValue/);

      // missing-datatype
      const noDatatype = structuredClone(baseTextJson);
      delete fieldValueConstraints(noDatatype).datatype;
      expect(() => reader.readFromObject(noDatatype)).toThrow(/datatype/);

      // old-schema-on-definition
      const oldSchema = structuredClone(baseTextJson);
      oldSchema['schema:schemaVersion'] = '1.6.0';
      expect(() => reader.readFromObject(oldSchema)).toThrow(/1\.7\.0/);

      // negative-length
      const negLen = structuredClone(baseTextJson);
      fieldValueConstraints(negLen).minLength = -1;
      expect(() => reader.readFromObject(negLen)).toThrow(/minLength/);

      // inverted-lengths
      const invLen = structuredClone(baseTextJson);
      fieldValueConstraints(invLen).minLength = 17;
      expect(() => reader.readFromObject(invLen)).toThrow(/Minimum length/);

      // bad-regex: outside a worker scope, pattern validation is pending (not synchronously evaluated);
      // inside an isolated RegexChecks worker scope, invalid regex syntax is rejected.
      const badRegex = structuredClone(baseTextJson);
      fieldValueConstraints(badRegex).regex = '[';
      const pendingBadRegex = reader.readFromObject(badRegex).valueConstraint;
      const pendingReport = TemplateValueValidator.validate(pendingBadRegex);
      expect(pendingReport.isValid).toBe(false);
      expect(pendingReport.findings.map((f) => f.code)).toContain('regexPending');

      const badRegexSummary = await withRegexWorker(() => TemplateValueValidator.validate(pendingBadRegex));
      expect(badRegexSummary.canSave).toBe(false);
      expect(badRegexSummary.findings.map((f) => f.code)).toContain('templateConstraint');
      await expect(withRegexWorker(() => reader.readFromObject(badRegex))).rejects.toThrow(/regex/i);

      // inverted-range
      const invRange = structuredClone(baseNumericJson);
      fieldValueConstraints(invRange).minValue = 101;
      expect(() => reader.readFromObject(invRange)).toThrow(/Minimum value/);

      // negative-precision
      const negPrec = structuredClone(baseNumericJson);
      fieldValueConstraints(negPrec).decimalPlaces = -1;
      expect(() => reader.readFromObject(negPrec)).toThrow(/decimalPlaces/);

      // missing-operands
      const emptyValues = structuredClone(baseBranchJson);
      fieldValueConstraints(emptyValues).values = [];
      expect(() => reader.readFromObject(emptyValues)).toThrow(/nonempty/);

      // negative-depth
      const negDepth = structuredClone(baseBranchJson);
      asObjectArray(fieldValueConstraints(negDepth).values, 'values')[0].termMaxDepth = -1;
      expect(() => reader.readFromObject(negDepth)).toThrow(/termMaxDepth/);

      // missing-pin-id
      const noPinId = structuredClone(baseBranchJson);
      delete asObject(asObjectArray(fieldValueConstraints(noPinId).values, 'values')[0].version, 'version').id;
      expect(() => reader.readFromObject(noPinId)).toThrow(/pinned version/i);

      // bad-operator
      const badOp = structuredClone(baseBranchJson);
      asObjectArray(fieldValueConstraints(badOp).values, 'values')[0].type = 'future';
      expect(() => reader.readFromObject(badOp)).toThrow(/future/);

      // malformed composition refused: an intersection of fewer than two operands, an empty exclude, an unknown operator
      const withIntersection = structuredClone(baseBranchJson);
      fieldValueConstraints(withIntersection).values = [{ type: 'intersection', of: [] }];
      expect(() => reader.readFromObject(withIntersection)).toThrow(/at least two operands/i);

      const withExclude = structuredClone(baseBranchJson);
      fieldValueConstraints(withExclude).exclude = [];
      expect(() => reader.readFromObject(withExclude)).toThrow(/exclude/i);

      const withUnion = structuredClone(baseBranchJson);
      fieldValueConstraints(withUnion).values = [{ type: 'union', of: [] }];
      expect(() => reader.readFromObject(withUnion)).toThrow(/Unsupported value constraint operator "union"/);

      // experimental aliases rejected
      const withAlias = structuredClone(baseTextJson);
      withAlias.valueDomain = 'x';
      expect(() => reader.readFromObject(withAlias)).toThrow(/valueDomain/);
    });

    it('rejects all bound-field schema, mixing, unsupported-kind, and resolution violations', () => {
      const boundText = CedarBuilders.textFieldBuilder()
        .withAtId(FIELD_ID_1)
        .withSchemaName('Specimen ID')
        .withSchemaDescription('Specimen code')
        .withBoundValueConstraint(textDef)
        .build();
      const baseBoundJson = jsonWriters.getFieldWriterForField(boundText).getAsJsonNode(boundText);

      // old-schema-on-binding (JSON)
      const oldBoundJson = structuredClone(baseBoundJson);
      oldBoundJson['schema:schemaVersion'] = '1.6.0';
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(oldBoundJson)).toThrow(/1\.7\.0/);

      // missing-id, missing-version, version-map, latest, wrong-id-kind, both-forms (YAML)
      const badYamls: Array<[string, string]> = [
        [
          'missing-id',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  version: 1.2.2\n`,
        ],
        [
          'missing-version',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n`,
        ],
        [
          'version-map',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version:\n    id: 1.2.2\n`,
        ],
        [
          'latest',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: latest\n`,
        ],
        [
          'wrong-id-kind',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${FIELD_ID_1}\n  version: 1.2.2\n`,
        ],
        [
          'both-forms',
          `type: text-field\nname: X\nmodelVersion: 1.7.0\nminLength: 6\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 1.2.2\n`,
        ],
        [
          'old-model-version',
          `type: text-field\nname: X\nmodelVersion: 1.6.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 1.2.2\n`,
        ],
        [
          'unsupported-field-kind',
          `type: email-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 1.2.2\n`,
        ],
      ];

      for (const [, yamlInput] of badYamls) {
        expect(() => yamlReaders.getTemplateFieldReader().readFromString(yamlInput)).toThrow();
      }

      // Resolve stage: wrong-version, unknown-id, draft target, wrong-family
      const wrongVersion = yamlReaders
        .getTemplateFieldReader()
        .readFromString(`type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 1.2.3\n`).field;
      expect(() => ValueConstraintResolver.resolveField(wrongVersion, registry)).toThrow(ValueConstraintResolutionError);

      const unknownId = yamlReaders
        .getTemplateFieldReader()
        .readFromString(`type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${UNKNOWN_VC_ID}\n  version: 1.2.2\n`).field;
      expect(() => ValueConstraintResolver.resolveField(unknownId, registry)).toThrow(ValueConstraintResolutionError);

      const draftTarget = yamlReaders
        .getTemplateFieldReader()
        .readFromString(`type: text-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 0.0.1\n`).field;
      let draftErr: unknown;
      try {
        ValueConstraintResolver.resolveField(draftTarget, registry);
      } catch (err) {
        draftErr = err;
      }
      expect(draftErr).toBeInstanceOf(ValueConstraintResolutionError);
      expect((draftErr as ValueConstraintResolutionError).reason).toBe('NOT_PUBLISHED');

      const wrongFamily = yamlReaders
        .getTemplateFieldReader()
        .readFromString(`type: numeric-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${TEXT_VC_ID}\n  version: 1.2.2\n`).field;
      let familyErr: unknown;
      try {
        ValueConstraintResolver.resolveField(wrongFamily, registry);
      } catch (err) {
        familyErr = err;
      }
      expect(familyErr).toBeInstanceOf(ValueConstraintResolutionError);
      expect((familyErr as ValueConstraintResolutionError).reason).toBe('INCOMPATIBLE_DATATYPE');
    });
  });

  describe('VC10: snapshot tampering and silent detachment guards', () => {
    const textDef = buildSpecimenDefinition();
    const numericDef = buildPercentageDefinition();
    const branchDef = buildBranchDefinition();
    let registry: ReturnType<typeof ValueConstraintResolver.registryFrom>;
    beforeEach(() => {
      registry = ValueConstraintResolver.registryFrom([textDef, numericDef, branchDef]);
    });

    it('rejects altered text snapshot, altered numeric unit, and lost branch pin', () => {
      // snapshot-altered
      const boundText = CedarBuilders.textFieldBuilder()
        .withSchemaName('Specimen ID')
        .withSchemaDescription('Specimen code')
        .withBoundValueConstraint(textDef)
        .build();
      const textJson = jsonWriters.getFieldWriterForField(boundText).getAsJsonNode(boundText);
      fieldValueConstraints(textJson).minLength = 5;
      const tamperedText = jsonReaders.getTemplateFieldReader().readFromObject(textJson).field;
      expect(() => ValueConstraintResolver.verifyFieldProjection(tamperedText, registry)).toThrow(ValueConstraintVerificationError);

      // unit-altered
      const boundNumeric = CedarBuilders.numericFieldBuilder()
        .withSchemaName('Viability')
        .withSchemaDescription('Percent')
        .withBoundValueConstraint(numericDef)
        .build();
      const numJson = jsonWriters.getFieldWriterForField(boundNumeric).getAsJsonNode(boundNumeric);
      fieldValueConstraints(numJson).unitOfMeasure = 'mm';
      const tamperedNum = jsonReaders.getTemplateFieldReader().readFromObject(numJson).field;
      expect(() => ValueConstraintResolver.verifyFieldProjection(tamperedNum, registry)).toThrow(ValueConstraintVerificationError);

      // lost-pin
      const boundBranch = CedarBuilders.controlledTermFieldBuilder()
        .withSchemaName('Cell type')
        .withSchemaDescription('Epithelial')
        .withBoundValueConstraint(branchDef)
        .build();
      const branchJson = jsonWriters.getFieldWriterForField(boundBranch).getAsJsonNode(boundBranch);
      delete asObjectArray(fieldValueConstraints(branchJson).branches, 'branches')[0].version;
      const tamperedBranch = jsonReaders.getTemplateFieldReader().readFromObject(branchJson).field;
      expect(() => ValueConstraintResolver.verifyFieldProjection(tamperedBranch, registry)).toThrow(ValueConstraintVerificationError);
    });

    it('rejects silent detachment of _valueConstraintRef while permitting safe metadata edits', () => {
      const boundText = CedarBuilders.textFieldBuilder()
        .withSchemaName('Specimen ID')
        .withSchemaDescription('Specimen code')
        .withBoundValueConstraint(textDef)
        .build();

      const safeEdit = boundText.withChanges({ schema_description: 'Updated instructions.' });
      expect(() => ValueConstraintResolver.assertBindingsPreserved(boundText, safeEdit)).not.toThrow();

      const strippedJson = jsonWriters.getFieldWriterForField(boundText).getAsJsonNode(boundText);
      delete strippedJson._valueConstraintRef;
      strippedJson['schema:schemaVersion'] = '1.6.0';
      const detached = jsonReaders.getTemplateFieldReader().readFromObject(strippedJson).field;
      expect(() => ValueConstraintResolver.assertBindingsPreserved(boundText, detached)).toThrow(ValueConstraintUpdateError);
    });
  });

  describe('Nested and repeated schemas: 1.7.0 propagation, deduplicated resolution, and round trips', () => {
    const textDef = buildSpecimenDefinition();
    const numericDef = buildPercentageDefinition();

    it('preserves references on rename, while allowing a distinct replacement under the old key', () => {
      const field = (id: string, bound: boolean) => {
        const builder = CedarBuilders.textFieldBuilder().withAtId(id).withSchemaName('Specimen ID').withSchemaDescription('Code');
        return (bound ? builder.withValueConstraintRef(textDef.toReference()) : builder).build();
      };
      const schema = (key: string, id: string, bound: boolean, duplicate = false) => {
        const child = field(id, bound);
        const builder = CedarBuilders.templateBuilder()
          .withSchemaName('Intake')
          .withSchemaDescription('Specimen intake')
          .addChild(child, child.createDeploymentBuilder(key).build());
        if (duplicate) {
          const second = field(id, true);
          builder.addChild(second, second.createDeploymentBuilder('another').build());
        }
        return builder.build();
      };
      const prior = schema('original', FIELD_ID_1, true);
      const renamed = schema('renamed', FIELD_ID_1, false);
      expect(() => ValueConstraintResolver.assertBindingsPreserved(prior, renamed)).toThrow(ValueConstraintUpdateError);
      expect(() => ValueConstraintResolver.assertBindingsPreserved(prior, schema('original', FIELD_ID_2, false))).not.toThrow();
      const repeated = schema('original', FIELD_ID_1, true, true);
      expect(() => ValueConstraintResolver.assertBindingsPreserved(repeated, schema('renamed', FIELD_ID_1, true, true))).not.toThrow();
      expect(() => ValueConstraintResolver.assertBindingsPreserved(repeated, renamed)).toThrow(/Multiple prior occurrences/);
    });

    it('propagates 1.7.0 to enclosing elements and templates, keeps unbound siblings at 1.6.0, and deduplicates registry lookups', () => {
      const repeatedBoundCollection = CedarBuilders.textFieldBuilder()
        .withSchemaName('Specimen ID at collection')
        .withSchemaDescription('Collection tube code')
        .withValueConstraintRef(textDef.toReference())
        .build();
      const boundReceipt = CedarBuilders.textFieldBuilder()
        .withSchemaName('Specimen ID at receipt')
        .withSchemaDescription('Receipt tube code')
        .withDefaultValue('SP-A12')
        .withValueConstraintRef(textDef.toReference())
        .build();
      const unboundSibling = CedarBuilders.textFieldBuilder()
        .withSchemaName('Free notes')
        .withSchemaDescription('Unconstrained sibling')
        .build();
      const boundViability = CedarBuilders.numericFieldBuilder()
        .withSchemaName('Cell viability')
        .withSchemaDescription('Percentage')
        .withValueConstraintRef(numericDef.toReference())
        .build();

      const nestedElement = CedarBuilders.templateElementBuilder()
        .withSchemaName('Specimen group')
        .withSchemaDescription('Repeated group')
        .addChild(
          repeatedBoundCollection,
          repeatedBoundCollection.createDeploymentBuilder('collectionId').withMultiInstance(true).withMinItems(1).build(),
        )
        .addChild(boundReceipt, boundReceipt.createDeploymentBuilder('receiptId').build())
        .addChild(unboundSibling, unboundSibling.createDeploymentBuilder('notes').build())
        .build();

      const template = CedarBuilders.templateBuilder()
        .withSchemaName('Specimen protocol')
        .withSchemaDescription('Protocol with nested and repeated bound fields')
        .addChild(nestedElement, nestedElement.createDeploymentBuilder('specimens').withMultiInstance(true).withMinItems(1).build())
        .addChild(boundViability, boundViability.createDeploymentBuilder('viability').build())
        .build();

      // Deduplicated lookup counter
      let lookupCount = 0;
      const innerRegistry = ValueConstraintResolver.registryFrom([textDef, numericDef]);
      const countingRegistry: ValueConstraintRegistry = {
        get(id: string, version: string) {
          lookupCount++;
          return innerRegistry.get(id, version);
        },
      };

      const refs = ValueConstraintResolver.collectReferences(template);
      expect(refs).toHaveLength(2);

      const resolvedTemplate = ValueConstraintResolver.resolveTemplate(template, countingRegistry);
      // 3 bound fields referencing only 2 distinct (id, version) pairs -> exactly 2 lookups
      expect(lookupCount).toBe(2);
      expect(resolvedTemplate.requiresExtendedModelVersion()).toBe(true);

      // JSON serialization: template=1.7.0, nested repeated element=1.7.0, bound fields=1.7.0, unbound sibling=1.6.0
      const templateJson = jsonWriters.getTemplateWriter().getAsJsonNode(resolvedTemplate);
      const templateProps = asObject(templateJson.properties, 'template.properties');
      const specimens = asObject(templateProps.specimens, 'specimens');
      const specimensItems = asObject(specimens.items, 'specimens.items');
      const specimensProps = asObject(specimensItems.properties, 'specimens.items.properties');
      const collectionId = asObject(specimensProps.collectionId, 'collectionId');
      const collectionIdItems = asObject(collectionId.items, 'collectionId.items');
      const notes = asObject(specimensProps.notes, 'notes');
      const viability = asObject(templateProps.viability, 'viability');

      expect(templateJson['schema:schemaVersion']).toBe('1.7.0');
      expect(specimens.type).toBe('array');
      expect(specimensItems['schema:schemaVersion']).toBe('1.7.0');
      expect(collectionId.type).toBe('array');
      expect(collectionIdItems['schema:schemaVersion']).toBe('1.7.0');
      expect(collectionIdItems._valueConstraintRef).toEqual({
        id: TEXT_VC_ID,
        version: '1.2.2',
      });
      expect(notes['schema:schemaVersion']).toBe('1.6.0');
      expect(Object.hasOwn(notes, '_valueConstraintRef')).toBe(false);
      expect(viability['schema:schemaVersion']).toBe('1.7.0');

      // JSON read -> verify projections -> YAML write -> YAML read -> resolve -> verify
      const reReadJson = jsonReaders.getTemplateReader().readFromObject(templateJson).template;
      ValueConstraintResolver.verifyArtifactProjections(reReadJson, innerRegistry);
      expect(TemplateValueValidator.validate(reReadJson).canSave).toBe(true);

      const templateYaml = yamlWriters.getTemplateWriter().getAsYamlString(reReadJson);
      const reReadYaml = yamlReaders.getTemplateReader().readFromString(templateYaml).template;
      const reResolved = ValueConstraintResolver.resolveTemplate(reReadYaml, innerRegistry);
      ValueConstraintResolver.verifyArtifactProjections(reResolved, innerRegistry);

      // Rejecting 1.6.0 on enclosing template containing bound children
      const downgradedTemplateJson = structuredClone(templateJson);
      downgradedTemplateJson['schema:schemaVersion'] = '1.6.0';
      expect(() => jsonReaders.getTemplateReader().readFromObject(downgradedTemplateJson)).toThrow(/1\.7\.0/);

      // Update guard catches silent detachment inside nested repeated element
      const detachedChildJson = structuredClone(templateJson);
      const detachedSpecimens = asObject(asObject(detachedChildJson.properties, 'properties').specimens, 'specimens');
      const detachedReceipt = asObject(
        asObject(asObject(detachedSpecimens.items, 'specimens.items').properties, 'specimens.items.properties').receiptId,
        'receiptId',
      );
      delete detachedReceipt._valueConstraintRef;
      detachedReceipt['schema:schemaVersion'] = '1.6.0';
      const detachedTemplate = jsonReaders.getTemplateReader().readFromObject(detachedChildJson).template;
      expect(() => ValueConstraintResolver.assertBindingsPreserved(reReadJson, detachedTemplate)).toThrow(ValueConstraintUpdateError);
    });
  });

  describe('CedarValueConstraintId and MapValueConstraintRegistry edge cases', () => {
    it('validates CedarValueConstraintId and rejects conflicting registry entries', () => {
      expect(CedarValueConstraintId.isValidValueConstraintId(TEXT_VC_ID)).toBe(true);
      expect(CedarValueConstraintId.isValidValueConstraintId(FIELD_ID_1)).toBe(false);
      for (const bad of [TEXT_VC_ID + '?revision=2', TEXT_VC_ID + '#copy', 'urn:x/value-constraints/y', 'https://host/?link=' + TEXT_VC_ID]) {
        expect(CedarValueConstraintId.isValidValueConstraintId(bad)).toBe(false);
        expect(() => CedarValueConstraintId.forValue(bad)).toThrow();
      }
      expect(CedarValueConstraintId.forValue(null)).toBe(CedarValueConstraintId.NULL);
      expect(() => CedarValueConstraintId.forValue(FIELD_ID_1)).toThrow(/value-constraints/);

      const reg = new MapValueConstraintRegistry();
      const def1 = buildSpecimenDefinition();
      reg.register(def1);
      expect(reg.size).toBe(1);
      // Re-registering an equal definition is idempotent
      reg.register(def1.clone());
      expect(reg.size).toBe(1);
      // Conflicting definition for same (id, version) throws
      const conflicting = def1.withChanges({ schema_name: 'Different name' });
      expect(() => reg.register(conflicting)).toThrow(/Conflicting/);
    });
  });

  describe('VC04 & VC05: coded operand projections, same-acronym multi-system preservation, and depths', () => {
    const HASH_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    const HASH_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const HASH_C = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';

    const buildCell = () =>
      new ControlledTermClassBuilder()
        .withSource('SYN')
        .withIri(new Iri('https://example.org/ontology/cell'))
        .withSourceSystem('bioportal')
        .withUri(new Iri('https://example.org/ontology/cell#Cell1'))
        .withType(BioportalTermType.ONTOLOGY_CLASS)
        .withPrefLabel('cell')
        .withLabel('Cell of interest')
        .withLinks({
          landingPage: 'https://example.org/catalog/cell',
          icon: 'https://example.org/icons/cell.svg',
        })
        .withVersion(new ControlledTermVersion(HASH_A, '2026-07-01', '2026-07-01'))
        .build();

    const buildOther = () =>
      new ControlledTermClassBuilder()
        .withSource('SYN')
        .withIri(new Iri('https://example.org/ontology/other'))
        .withSourceSystem('ols')
        .withUri(new Iri('https://example.org/ontology/cell#Cell1'))
        .withType(BioportalTermType.ONTOLOGY_CLASS)
        .withPrefLabel('cell')
        .withLabel('cell')
        .withVersion(new ControlledTermVersion(HASH_C, '2026-09-29', '2026-09-29'))
        .build();

    const buildOntology = (exclusions: readonly string[] = []) =>
      new ControlledTermOntologyBuilder()
        .withAcronym('SYN')
        .withName('Synthetic Cell Ontology')
        .withUri(new Iri('https://example.org/ontologies/SYN'))
        .withIri(new Iri('https://example.org/ontology/cell'))
        .withSourceSystem('bioportal')
        .withNumTerms(8)
        .withVersion(new ControlledTermVersion(HASH_B, '2025-04-01', '2025-04-01'))
        .withExclusions(exclusions)
        .build();

    const buildExternal = (exclusions: readonly string[] = []) =>
      new ControlledTermValueSetBuilder()
        .withVsCollection('VS')
        .withUri(new Iri('https://example.org/sets/colours'))
        .withName('Colours')
        .withNumTerms(3)
        .withSourceSystem('bioportal')
        .withVersion(new ControlledTermVersion(HASH_C, '2026-09-29', '2026-09-29'))
        .withExclusions(exclusions)
        .build();

    const buildBranchDepth = (depth: number) =>
      new ControlledTermBranchBuilder()
        .withAcronym('SYN')
        .withSource('Synthetic Cell Ontology')
        .withIri(new Iri('https://example.org/ontology/cell'))
        .withSourceSystem('bioportal')
        .withUri(new Iri('https://example.org/ontology/cell#Cell1'))
        .withName('cell')
        .withMaxDepth(depth)
        .withVersion(new ControlledTermVersion(HASH_A, '2026-07-01', '2026-07-01'))
        .build();

    it('preserves exact standalone keys and bound projections for class, ontology, depth1, depth2, and mixed operands', () => {
      const mixedDef = CedarBuilders.valueConstraintBuilder()
        .withAtId(BRANCH_VC_ID)
        .withSchemaName('Mixed synthetic operands')
        .withSchemaDescription('Covers class, depth1, depth2, ontology, and second same-acronym class.')
        .withStatus(BiboStatus.PUBLISHED)
        .withVersion('1.0.0')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addClass(buildCell())
        .addBranch(buildBranchDepth(1))
        .addBranch(buildBranchDepth(2))
        .addOntology(buildOntology())
        .addClass(buildOther())
        .build();

      // Standalone JSON -> YAML -> JSON round trip
      const standaloneJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(mixedDef);
      const standaloneValues = asObjectArray(fieldValueConstraints(standaloneJson).values, 'values');
      expect(standaloneValues[0]).toMatchObject({
        type: 'class',
        sourceAcronym: 'SYN',
        sourceIri: 'https://example.org/ontology/cell',
        sourceSystem: 'bioportal',
        termIri: 'https://example.org/ontology/cell#Cell1',
        termType: 'class',
        termLabel: 'cell',
        termDisplayLabel: 'Cell of interest',
      });
      expect(standaloneValues[3]).toMatchObject({
        type: 'ontology',
        sourceAcronym: 'SYN',
        sourceName: 'Synthetic Cell Ontology',
        sourceUri: 'https://example.org/ontologies/SYN',
        sourceIri: 'https://example.org/ontology/cell',
        sourceSystem: 'bioportal',
        termCount: 8,
      });

      const standaloneYaml = yamlWriters.getValueConstraintWriter().getAsYamlString(mixedDef);
      const fromYaml = yamlReaders.getValueConstraintReader().readFromString(standaloneYaml).valueConstraint;
      expect(fromYaml.equals(mixedDef)).toBe(true);

      // Bound field projection checks exact JSON field entries
      const boundField = CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID_3)
        .withSchemaName('Mixed coded field')
        .withSchemaDescription('Bound to mixed definition')
        .withBoundValueConstraint(mixedDef)
        .build();
      const boundJson = jsonWriters.getFieldWriterForField(boundField).getAsJsonNode(boundField);
      const vc = fieldValueConstraints(boundJson);

      const classes = asObjectArray(vc.classes, 'classes');
      expect(classes).toHaveLength(2);
      expect(classes[0]).toEqual({
        uri: 'https://example.org/ontology/cell#Cell1',
        source: 'SYN',
        label: 'Cell of interest',
        prefLabel: 'cell',
        type: 'OntologyClass',
        iri: 'https://example.org/ontology/cell',
        sourceSystem: 'bioportal',
        version: { id: HASH_A, effectiveDate: '2026-07-01', declaredVersion: '2026-07-01' },
        links: {
          landingPage: 'https://example.org/catalog/cell',
          icon: 'https://example.org/icons/cell.svg',
        },
      });
      expect(classes[1]).toEqual({
        uri: 'https://example.org/ontology/cell#Cell1',
        source: 'SYN',
        label: 'cell',
        prefLabel: 'cell',
        type: 'OntologyClass',
        iri: 'https://example.org/ontology/other',
        sourceSystem: 'ols',
        version: { id: HASH_C, effectiveDate: '2026-09-29', declaredVersion: '2026-09-29' },
      });

      const ontologies = asObjectArray(vc.ontologies, 'ontologies');
      expect(ontologies).toEqual([
        {
          uri: 'https://example.org/ontologies/SYN',
          acronym: 'SYN',
          name: 'Synthetic Cell Ontology',
          numTerms: 8,
          iri: 'https://example.org/ontology/cell',
          sourceSystem: 'bioportal',
          version: { id: HASH_B, effectiveDate: '2025-04-01', declaredVersion: '2025-04-01' },
        },
      ]);

      const valueSets = asObjectArray(vc.valueSets, 'valueSets');
      expect(valueSets).toEqual([]);

      const branches = asObjectArray(vc.branches, 'branches');
      expect(branches).toEqual([
        {
          uri: 'https://example.org/ontology/cell#Cell1',
          source: 'Synthetic Cell Ontology',
          acronym: 'SYN',
          name: 'cell',
          maxDepth: 1,
          iri: 'https://example.org/ontology/cell',
          sourceSystem: 'bioportal',
          version: { id: HASH_A, effectiveDate: '2026-07-01', declaredVersion: '2026-07-01' },
        },
        {
          uri: 'https://example.org/ontology/cell#Cell1',
          source: 'Synthetic Cell Ontology',
          acronym: 'SYN',
          name: 'cell',
          maxDepth: 2,
          iri: 'https://example.org/ontology/cell',
          sourceSystem: 'bioportal',
          version: { id: HASH_A, effectiveDate: '2026-07-01', declaredVersion: '2026-07-01' },
        },
      ]);
    });

    it('VC04-same-acronym: preserves two terms with the same acronym and distinct source systems in exact order', () => {
      const sameAcronymDef = CedarBuilders.valueConstraintBuilder()
        .withAtId(BRANCH_VC_ID)
        .withSchemaName('Same acronym two systems')
        .withSchemaDescription('Two SYN classes from ols and bioportal.')
        .withStatus(BiboStatus.PUBLISHED)
        .withVersion('1.0.0')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addClass(buildOther())
        .addClass(buildCell())
        .build();

      const yaml = yamlWriters.getValueConstraintWriter().getAsYamlString(sameAcronymDef);
      const roundTripped = yamlReaders.getValueConstraintReader().readFromString(yaml).valueConstraint;
      expect(roundTripped.equals(sameAcronymDef)).toBe(true);
      expect(roundTripped.rules.classes).toHaveLength(2);
      expect(roundTripped.rules.classes[0].sourceSystem).toBe('ols');
      expect(roundTripped.rules.classes[0].iri?.getValue()).toBe('https://example.org/ontology/other');
      expect(roundTripped.rules.classes[1].sourceSystem).toBe('bioportal');
      expect(roundTripped.rules.classes[1].iri?.getValue()).toBe('https://example.org/ontology/cell');
      expect(roundTripped.rules.classes[1].label).toBe('Cell of interest');

      // Inline field JSON -> YAML -> JSON preserves both entries in order
      const inlineField = CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID_3)
        .withSchemaName('Inline same acronym')
        .withSchemaDescription('Two SYN classes')
        .addClass(buildOther())
        .addClass(buildCell())
        .build();
      const inlineYaml = yamlWriters.getFieldWriterForField(inlineField).getAsYamlString(inlineField);
      const inlineBack = yamlReaders.getTemplateFieldReader().readFromString(inlineYaml).field;
      const inlineJson = jsonWriters.getFieldWriterForField(inlineBack).getAsJsonNode(inlineBack);
      const classes = asObjectArray(fieldValueConstraints(inlineJson).classes, 'classes');
      expect(classes.map((c) => c.sourceSystem)).toEqual(['ols', 'bioportal']);
    });

    it('VC11: preserves per-source exclusions inline and the field-wide exclude that replaces them on standalone and bound round trips', () => {
      const ontologyExclusions = ['https://example.org/ontology/cell#Cell2', 'https://example.org/ontology/cell#Cell1'];
      const valueSetExclusions = ['https://example.org/sets/colours#red', 'https://example.org/sets/colours#blue'];

      // 1. Inline ControlledTermField JSON -> YAML -> JSON (keeps 1.6.0, no field-wide exclude or actions)
      const inlineField = CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID_3)
        .withSchemaName('Scoped exclusions inline')
        .withSchemaDescription('Inline ontology and valueSet with per-source exclusions')
        .addOntology(buildOntology(ontologyExclusions))
        .addValueSet(buildExternal(valueSetExclusions))
        .build();

      const inlineJson1 = jsonWriters.getFieldWriterForField(inlineField).getAsJsonNode(inlineField);
      expect(inlineJson1['schema:schemaVersion']).toBe('1.6.0');
      expect(Object.hasOwn(fieldValueConstraints(inlineJson1), 'actions')).toBe(false);
      expect(Object.hasOwn(fieldValueConstraints(inlineJson1), 'exclude')).toBe(false);
      expect(asObjectArray(fieldValueConstraints(inlineJson1).ontologies, 'ontologies')[0].exclusions).toEqual(ontologyExclusions);
      expect(asObjectArray(fieldValueConstraints(inlineJson1).valueSets, 'valueSets')[0].exclusions).toEqual(valueSetExclusions);

      const inlineFromJson = jsonReaders.getTemplateFieldReader().readFromObject(inlineJson1).field;
      const inlineYaml = yamlWriters.getFieldWriterForField(inlineFromJson).getAsYamlString(inlineFromJson);
      const inlineFromYaml = yamlReaders.getTemplateFieldReader().readFromString(inlineYaml).field;
      const inlineJson2 = jsonWriters.getFieldWriterForField(inlineFromYaml).getAsJsonNode(inlineFromYaml);
      expect(asObjectArray(fieldValueConstraints(inlineJson2).ontologies, 'ontologies')[0].exclusions).toEqual(ontologyExclusions);
      expect(asObjectArray(fieldValueConstraints(inlineJson2).valueSets, 'valueSets')[0].exclusions).toEqual(valueSetExclusions);
      expect(inlineJson2['schema:schemaVersion']).toBe('1.6.0');

      // 2. A standalone definition states no per-ontology exclusions. Its field-wide exclude removes the same terms.
      const excludedClass = (uri: string) =>
        new ControlledTermClassBuilder()
          .withSource('SYN')
          .withUri(new Iri(uri))
          .withType(BioportalTermType.ONTOLOGY_CLASS)
          .withPrefLabel(uri.slice(uri.indexOf('#') + 1))
          .withLabel(uri.slice(uri.indexOf('#') + 1))
          .build();
      const standaloneBuilder = () =>
        CedarBuilders.valueConstraintBuilder()
          .withAtId(BRANCH_VC_ID)
          .withSchemaName('Scoped exclusions standalone')
          .withSchemaDescription('Ontology with a field-wide exclude')
          .withStatus(BiboStatus.PUBLISHED)
          .withVersion('1.0.0')
          .withDatatype(ValueConstraintDatatype.IRI);
      expect(() => standaloneBuilder().addOntology(buildOntology(ontologyExclusions)).build()).toThrow(
        /Per-ontology "exclusions" are retired on standalone value constraints at _valueConstraints\/values\/0\/exclusions/,
      );
      const standaloneDef = standaloneBuilder()
        .addOntology(buildOntology())
        .addClass(buildCell())
        .withExclude(ontologyExclusions.map(excludedClass))
        .build();

      const vcJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(standaloneDef);
      const vcValues = asObjectArray(fieldValueConstraints(vcJson).values, 'values');
      expect(Object.hasOwn(vcValues[0], 'exclusions')).toBe(false);
      expect(asObjectArray(fieldValueConstraints(vcJson).exclude, 'exclude').map((entry) => entry.termIri)).toEqual(ontologyExclusions);
      const withExclusions = structuredClone(vcJson);
      asObjectArray(fieldValueConstraints(withExclusions).values, 'values')[0].exclusions = ontologyExclusions;
      expect(() => jsonReaders.getValueConstraintReader().readFromObject(withExclusions)).toThrow(/exclusions/);

      const vcFromJson = jsonReaders.getValueConstraintReader().readFromObject(vcJson).valueConstraint;
      expect(vcFromJson.equals(standaloneDef)).toBe(true);
      const vcYaml = yamlWriters.getValueConstraintWriter().getAsYamlString(vcFromJson);
      const vcFromYaml = yamlReaders.getValueConstraintReader().readFromString(vcYaml).valueConstraint;
      expect(vcFromYaml.equals(standaloneDef)).toBe(true);

      // 3. Bound ControlledTermField YAML -> resolve -> JSON composed projection + tamper detection
      const registry = ValueConstraintResolver.registryFrom([standaloneDef]);
      const boundYaml = [
        'type: controlled-term-field',
        'name: Bound scoped exclusions',
        'description: Uses published constraint with a field-wide exclude',
        'constraint:',
        `  id: ${BRANCH_VC_ID}`,
        '  version: 1.0.0',
        `id: ${FIELD_ID_3}`,
        'status: draft',
        'version: 0.0.1',
        'modelVersion: 1.7.0',
      ].join('\n');

      const unresolved = yamlReaders.getTemplateFieldReader().readFromString(boundYaml).field;
      const resolved = ValueConstraintResolver.resolveField(unresolved, registry);
      ValueConstraintResolver.verifyFieldProjection(resolved, registry);

      const boundJson = jsonWriters.getFieldWriterForField(resolved).getAsJsonNode(resolved);
      expect(fieldValueConstraints(boundJson).values).toEqual(fieldValueConstraints(vcJson).values);
      expect(fieldValueConstraints(boundJson).exclude).toEqual(fieldValueConstraints(vcJson).exclude);
      expect(asObjectArray(fieldValueConstraints(boundJson).ontologies, 'ontologies')).toEqual([]);
      expect(asObjectArray(fieldValueConstraints(boundJson).valueSets, 'valueSets')).toEqual([]);

      // Dropping or reordering the field-wide exclude on the bound projection is caught by verifyFieldProjection
      const droppedExcludeJson = structuredClone(boundJson);
      fieldValueConstraints(droppedExcludeJson).exclude = [asObjectArray(fieldValueConstraints(boundJson).exclude, 'exclude')[0]];
      const tampered = jsonReaders.getTemplateFieldReader().readFromObject(droppedExcludeJson).field;
      expect(() => ValueConstraintResolver.verifyFieldProjection(tampered, registry)).toThrow(ValueConstraintVerificationError);
      const reorderedJson = structuredClone(boundJson);
      fieldValueConstraints(reorderedJson).exclude = [...asObjectArray(fieldValueConstraints(boundJson).exclude, 'exclude')].reverse();
      const reordered = jsonReaders.getTemplateFieldReader().readFromObject(reorderedJson).field;
      expect(() => ValueConstraintResolver.verifyFieldProjection(reordered, registry)).toThrow(ValueConstraintVerificationError);

      // 4. Ordinary ontology and valueSet without exclusions omit the exclusions key in JSON and YAML
      const plainField = CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID_3)
        .withSchemaName('Ordinary sources')
        .withSchemaDescription('No exclusions')
        .addOntology(buildOntology())
        .addValueSet(buildExternal())
        .build();
      const plainJson = jsonWriters.getFieldWriterForField(plainField).getAsJsonNode(plainField);
      expect(Object.hasOwn(asObjectArray(fieldValueConstraints(plainJson).ontologies, 'ontologies')[0], 'exclusions')).toBe(false);
      expect(Object.hasOwn(asObjectArray(fieldValueConstraints(plainJson).valueSets, 'valueSets')[0], 'exclusions')).toBe(false);
      const plainYaml = YamlSourcePolicy.parse(yamlWriters.getFieldWriterForField(plainField).getAsYamlString(plainField));
      const plainYamlValues = asObjectArray(plainYaml.values, 'values');
      expect(Object.hasOwn(plainYamlValues[0], 'exclusions')).toBe(false);
      expect(Object.hasOwn(plainYamlValues[1], 'exclusions')).toBe(false);
    });
  });
});
