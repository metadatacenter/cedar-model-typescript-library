import {
  BiboStatus,
  BioportalTermType,
  CedarArtifactId,
  CedarBuilders,
  CedarValueConstraintId,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermOntologyBuilder,
  ControlledTermVersion,
  Iri,
  MapValueConstraintRegistry,
  ModelCopies,
  NumberType,
  PavVersion,
  SchemaVersion,
  Template,
  TemplateElement,
  TemplateField,
  ValueConstraint,
  ValueConstraintDatatype,
  ValueConstraintReference,
  ValueConstraintRegistry,
  ValueConstraintResolutionError,
  ValueConstraintResolutionReason,
  ValueConstraintResolver,
  ValueConstraintUpdateError,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';

// Complements ValueConstraint.spec.ts: exact reasons, paths and messages for resolver,
// registry, projection, verification and reference rejections, plus resolution normalization.

const TEXT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001';
const NUMERIC_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000002';
const BRANCH_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000003';
const SHORT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000004';
const FIELD_ID_A = 'https://repo.metadatacenter.org/template-fields/40000000-0000-4000-8000-000000000001';
const FIELD_ID_B = 'https://repo.metadatacenter.org/template-fields/40000000-0000-4000-8000-000000000002';
const PIN_HASH = 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';

function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to throw.');
}

function expectResolutionError(fn: () => unknown, reason: ValueConstraintResolutionReason, path: string): ValueConstraintResolutionError {
  const error = captureError(fn);
  expect(error).toBeInstanceOf(ValueConstraintResolutionError);
  const typed = error as ValueConstraintResolutionError;
  expect(typed.name).toBe('ValueConstraintResolutionError');
  expect(typed.reason).toBe(reason);
  expect(typed.path).toBe(path);
  return typed;
}

function expectVerificationError(fn: () => unknown, path: string): ValueConstraintVerificationError {
  const error = captureError(fn);
  expect(error).toBeInstanceOf(ValueConstraintVerificationError);
  const typed = error as ValueConstraintVerificationError;
  expect(typed.name).toBe('ValueConstraintVerificationError');
  expect(typed.path).toBe(path);
  return typed;
}

function textDefinition(status: BiboStatus = BiboStatus.PUBLISHED, version: string = '1.2.2'): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(TEXT_VC_ID)
    .withSchemaName('Specimen identifier')
    .withSchemaDescription('Specimen codes')
    .withStatus(status)
    .withVersion(version)
    .withDatatype(ValueConstraintDatatype.STRING)
    .withMinLength(6)
    .withMaxLength(16)
    .withRegex('^SP-[A-Z0-9]+$')
    .build();
}

function shortTextDefinition(): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(SHORT_VC_ID)
    .withSchemaName('Short code')
    .withSchemaDescription('Two to four characters')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.0.0')
    .withDatatype(ValueConstraintDatatype.STRING)
    .withMinLength(2)
    .withMaxLength(4)
    .build();
}

function numericDefinition(
  datatype: ValueConstraintDatatype = ValueConstraintDatatype.DECIMAL,
  decimalPlaces: number | null = 1,
): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(NUMERIC_VC_ID)
    .withSchemaName('Percentage')
    .withSchemaDescription('Zero through one hundred')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.3.3')
    .withDatatype(datatype)
    .withUnit('%')
    .withMinValue(0)
    .withMaxValue(100)
    .withDecimalPlaces(decimalPlaces)
    .build();
}

function branch(maxDepth: number = 0) {
  return new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withName('epithelial cell')
    .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000066'))
    .withMaxDepth(maxDepth)
    .withSourceSystem('bioportal')
    .withVersion(new ControlledTermVersion(PIN_HASH, '2026-07-01', '2026-07-01'))
    .build();
}

function ontology() {
  return new ControlledTermOntologyBuilder()
    .withAcronym('OBI')
    .withName('Ontology for Biomedical Investigations')
    .withUri(new Iri('https://data.bioontology.org/ontologies/OBI'))
    .withSourceSystem('bioportal')
    .withNumTerms(4200)
    .build();
}

function ontologyClass() {
  return new ControlledTermClassBuilder()
    .withSource('CL')
    .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000540'))
    .withType(BioportalTermType.ONTOLOGY_CLASS)
    .withPrefLabel('neuron')
    .withLabel('neuron')
    .withSourceSystem('bioportal')
    .build();
}

function branchDefinition(): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(BRANCH_VC_ID)
    .withSchemaName('Epithelial cell types')
    .withSchemaDescription('Cell Ontology branch')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.0.0')
    .withDatatype(ValueConstraintDatatype.IRI)
    .addBranch(branch())
    .build();
}

function inlineText(name: string = 'Specimen ID'): TemplateField {
  return CedarBuilders.textFieldBuilder().withSchemaName(name).withSchemaDescription('Code').build();
}

function inlineNumeric(): TemplateField {
  return CedarBuilders.numericFieldBuilder().withSchemaName('Viability').withSchemaDescription('Percent').build();
}

function inlineControlled(): TemplateField {
  return CedarBuilders.controlledTermFieldBuilder().withSchemaName('Cell type').withSchemaDescription('Cell').build();
}

function unresolvedText(ref: ValueConstraintReference, id: string | null = null, defaultValue: string | null = null): TemplateField {
  const builder = CedarBuilders.textFieldBuilder().withSchemaName('Bound text').withSchemaDescription('Bound').withValueConstraintRef(ref);
  if (id !== null) builder.withAtId(id);
  if (defaultValue !== null) builder.withDefaultValue(defaultValue);
  return builder.build();
}

function unresolvedNumeric(ref: ValueConstraintReference, defaultValue: number | null = null): TemplateField {
  const builder = CedarBuilders.numericFieldBuilder()
    .withSchemaName('Bound numeric')
    .withSchemaDescription('Bound')
    .withValueConstraintRef(ref);
  if (defaultValue !== null) builder.withDefaultValue(defaultValue);
  return builder.build();
}

type Child = TemplateField | TemplateElement;

function element(children: Array<[string, Child]>): TemplateElement {
  const builder = CedarBuilders.templateElementBuilder().withSchemaName('Group').withSchemaDescription('Nested group');
  for (const [key, child] of children) builder.addChild(child, child.createDeploymentBuilder(key).build());
  return builder.build();
}

function template(children: Array<[string, Child]>): Template {
  const builder = CedarBuilders.templateBuilder().withSchemaName('Protocol').withSchemaDescription('Protocol');
  for (const [key, child] of children) builder.addChild(child, child.createDeploymentBuilder(key).build());
  return builder.build();
}

/** Replace a resolved field's projected rules with those of another field of the same kind. */
function withRulesOf<T extends TemplateField>(bound: T, donor: TemplateField): T {
  return ModelCopies.withChanges(bound, { valueConstraints: donor.valueConstraints } as never);
}

describe('ValueConstraintResolver edge cases', () => {
  const textDef = textDefinition();
  const numericDef = numericDefinition();
  const branchDef = branchDefinition();
  const shortDef = shortTextDefinition();
  let registry: ReturnType<typeof ValueConstraintResolver.registryFrom>;
  beforeEach(() => {
    registry = ValueConstraintResolver.registryFrom([textDef, numericDef, branchDef, shortDef]);
  });

  describe('error types', () => {
    it('carries name, reason, path and message on each error class', () => {
      const resolution = new ValueConstraintResolutionError('UNKNOWN_REFERENCE', '/a', 'missing');
      expect(resolution).toBeInstanceOf(Error);
      expect([resolution.name, resolution.reason, resolution.path, resolution.message]).toEqual([
        'ValueConstraintResolutionError',
        'UNKNOWN_REFERENCE',
        '/a',
        'missing',
      ]);
      const verification = new ValueConstraintVerificationError('/b', 'drift');
      expect([verification.name, verification.path, verification.message]).toEqual(['ValueConstraintVerificationError', '/b', 'drift']);
      const update = new ValueConstraintUpdateError('/c', 'detached');
      expect([update.name, update.path, update.message]).toEqual(['ValueConstraintUpdateError', '/c', 'detached']);
    });
  });

  describe('MapValueConstraintRegistry', () => {
    it('starts empty, returns undefined for an unknown id and chains registrations', () => {
      const reg = new MapValueConstraintRegistry();
      expect(reg.size).toBe(0);
      expect(reg.get(TEXT_VC_ID, '1.2.2')).toBeUndefined();
      expect(reg.register(textDef).register(numericDef)).toBe(reg);
      expect(reg.size).toBe(2);
      expect(reg.get(TEXT_VC_ID, '1.2.2')?.equals(textDef)).toBe(true);
      expect(reg.get(SHORT_VC_ID, '1.2.2')).toBeUndefined();
    });

    it('answers a version it does not hold with the revision the id identifies', () => {
      const reg = ValueConstraintResolver.registryFrom([textDef]);
      expect(reg.get(TEXT_VC_ID, '1.2.3')?.equals(textDef)).toBe(true);
    });

    it('refuses two revisions that share an id, in whichever spelling, as the Java resolver does', () => {
      const other = textDefinition(BiboStatus.PUBLISHED, '2.0.0');
      const respelled = other.withChanges({ at_id: CedarArtifactId.forValue(TEXT_VC_ID.replace('https://', 'HTTPS://')) });
      for (const second of [other, respelled])
        expect(() => ValueConstraintResolver.registryFrom([textDef, second])).toThrow(/Conflicting value constraints share the id/);
      expect(ValueConstraintResolver.registryFrom([textDef, textDef.clone()]).size).toBe(1);
    });

    it('answers and resolves a reference that spells the id another way', () => {
      const spelled = TEXT_VC_ID.replace('https://', 'HTTPS://');
      const reg = ValueConstraintResolver.registryFrom([textDef]);
      expect(reg.get(spelled, '1.2.2')?.equals(textDef)).toBe(true);
      const field = unresolvedText(ValueConstraintReference.of(spelled, '1.2.2'));
      const resolved = ValueConstraintResolver.resolveField(field, reg);
      expect(resolved.valueConstraintRef?.id.getValue()).toBe(spelled);
      expect(() => ValueConstraintResolver.verifyFieldProjection(resolved, reg)).not.toThrow();
    });

    it.each([
      [
        'without id',
        () =>
          CedarBuilders.valueConstraintBuilder()
            .withSchemaName('No id')
            .withStatus(BiboStatus.PUBLISHED)
            .withDatatype(ValueConstraintDatatype.STRING)
            .build(),
      ],
      [
        'without version',
        () =>
          CedarBuilders.valueConstraintBuilder()
            .withAtId(TEXT_VC_ID)
            .withSchemaName('No version')
            .withVersion(PavVersion.NULL)
            .withDatatype(ValueConstraintDatatype.STRING)
            .build(),
      ],
    ])('refuses to register a definition %s, and refuses to reference it', (_label, build) => {
      const def = build();
      expect(() => new MapValueConstraintRegistry([def])).toThrow('Cannot register a value constraint without both id and version.');
      expect(() => def.toReference()).toThrow('A value constraint must have both an id and a version to produce a reference.');
    });
  });

  describe('ValueConstraintReference', () => {
    it('accepts typed id and version instances and exposes key, JSON node and equality', () => {
      const ref = ValueConstraintReference.of(CedarValueConstraintId.forValue(TEXT_VC_ID), PavVersion.forValue('1.2.2'));
      expect(ref.key()).toBe(`${TEXT_VC_ID}@1.2.2`);
      expect(ref.toJsonNode()).toEqual({ id: TEXT_VC_ID, version: '1.2.2' });
      expect(Object.isFrozen(ref)).toBe(true);
      expect(ref.equals(ValueConstraintReference.of(TEXT_VC_ID, '1.2.2'))).toBe(true);
      expect(ref.equals(ValueConstraintReference.of(TEXT_VC_ID, '1.2.3'))).toBe(false);
      expect(ref.equals(ValueConstraintReference.of(NUMERIC_VC_ID, '1.2.2'))).toBe(false);
      expect(ref.equals({ id: TEXT_VC_ID, version: '1.2.2' })).toBe(false);
      expect(ref.equals(null)).toBe(false);
      expect(ValueConstraintReference.fromNode({ id: TEXT_VC_ID, version: '1.2.2' }).equals(ref)).toBe(true);
    });

    it.each<[string, () => unknown, string | RegExp]>([
      [
        'a null typed id',
        () => ValueConstraintReference.of(CedarValueConstraintId.NULL, '1.0.0'),
        'Value constraint reference requires a non-null id at "constraint/id".',
      ],
      ['an empty id', () => ValueConstraintReference.of('', '1.0.0'), 'Missing or invalid value constraint identifier at "constraint/id".'],
      ['a field id', () => ValueConstraintReference.of(FIELD_ID_A, '1.0.0'), /expected a \/value-constraints\/<id> identity/],
      [
        'an empty version',
        () => ValueConstraintReference.of(TEXT_VC_ID, ''),
        'Value constraint reference requires a non-empty scalar version at "constraint/version".',
      ],
      [
        'the literal latest',
        () => ValueConstraintReference.of(TEXT_VC_ID, 'latest'),
        'Invalid value constraint reference version at "constraint/version": Invalid version "latest": expected three numbers without leading zeros, separated by periods.',
      ],
      [
        'an all-zero version',
        () => ValueConstraintReference.of(TEXT_VC_ID, '0.0.0'),
        'Invalid value constraint reference version at "constraint/version": Invalid version "0.0.0": a version is not all zeros.',
      ],
      [
        'a non-string version',
        () => ValueConstraintReference.of(TEXT_VC_ID, 2 as never),
        'Value constraint reference version at "constraint/version" must be a scalar version string.',
      ],
      [
        'a null typed version',
        () => ValueConstraintReference.of(TEXT_VC_ID, PavVersion.NULL),
        'Value constraint reference requires a version at "constraint/version".',
      ],
      [
        'an empty version at a custom location',
        () => ValueConstraintReference.of(TEXT_VC_ID, '', '/properties/x/_valueConstraintRef'),
        'Value constraint reference requires a non-empty scalar version at "/properties/x/_valueConstraintRef/version".',
      ],
    ])('of() rejects %s', (_label, fn, message) => {
      expect(fn).toThrow(message);
    });

    it('wraps the underlying version error as the cause', () => {
      const error = captureError(() => ValueConstraintReference.of(TEXT_VC_ID, '1.0')) as Error;
      expect(error.message).toMatch(/^Invalid value constraint reference version at "constraint\/version": /);
      expect(error.cause).toBeInstanceOf(Error);
      expect((error.cause as Error).message).toBe(
        'Invalid version "1.0": expected three numbers without leading zeros, separated by periods.',
      );
    });

    it.each<[string, unknown, string]>([
      ['null', null, 'Value constraint reference at "ref" must be an object with "id" and "version".'],
      ['a string', `${TEXT_VC_ID}@1.0.0`, 'Value constraint reference at "ref" must be an object with "id" and "version".'],
      ['an array', [TEXT_VC_ID, '1.0.0'], 'Value constraint reference at "ref" must be an object with "id" and "version".'],
      [
        'an extra key',
        { id: TEXT_VC_ID, version: '1.0.0', status: 'published' },
        'Unexpected key "status" in value constraint reference at "ref/status".',
      ],
      ['a missing id', { version: '1.0.0' }, 'Missing "id" in value constraint reference at "ref/id".'],
      ['a null id', { id: null, version: '1.0.0' }, 'Missing "id" in value constraint reference at "ref/id".'],
      ['a missing version', { id: TEXT_VC_ID }, 'Missing "version" in value constraint reference at "ref/version".'],
      ['an undefined version', { id: TEXT_VC_ID, version: undefined }, 'Missing "version" in value constraint reference at "ref/version".'],
      ['a numeric id', { id: 7, version: '1.0.0' }, 'Value constraint reference "id" must be a string at "ref/id".'],
      [
        'a numeric version',
        { id: TEXT_VC_ID, version: 1 },
        'Value constraint reference "version" must be a scalar version string at "ref/version".',
      ],
      [
        'a version map',
        { id: TEXT_VC_ID, version: { id: '1.0.0' } },
        'Value constraint reference "version" must be a scalar version string at "ref/version".',
      ],
      [
        'an empty version',
        { id: TEXT_VC_ID, version: '' },
        'Value constraint reference requires a non-empty scalar version at "ref/version".',
      ],
    ])('fromNode() rejects %s', (_label, node, message) => {
      expect(() => ValueConstraintReference.fromNode(node, 'ref')).toThrow(message);
    });
  });

  describe('collectReferences', () => {
    it('returns the reference of a bound field, nothing for an unbound one, and deduplicates within elements', () => {
      const ref = textDef.toReference();
      const bound = unresolvedText(ref);
      expect(ValueConstraintResolver.collectReferences(bound).map((r) => r.key())).toEqual([ref.key()]);
      expect(ValueConstraintResolver.collectReferences(inlineText())).toEqual([]);

      const group = element([
        ['a', unresolvedText(ref)],
        ['b', unresolvedText(ref)],
        ['c', unresolvedNumeric(numericDef.toReference())],
        ['d', inlineText('Notes')],
      ]);
      expect(ValueConstraintResolver.collectReferences(group).map((r) => r.key())).toEqual([ref.key(), numericDef.toReference().key()]);
    });
  });

  describe('resolveField', () => {
    it('returns an unbound field unchanged without consulting the registry', () => {
      const field = inlineText();
      const untouched: ValueConstraintRegistry = {
        get: () => {
          throw new Error('registry must not be consulted');
        },
      };
      expect(ValueConstraintResolver.resolveField(field, untouched)).toBe(field);
    });

    it('materializes the rule snapshot, marks the field resolved and keeps field-local data', () => {
      const field = unresolvedText(textDef.toReference(), FIELD_ID_A);
      expect(field.isUnresolvedValueConstraint()).toBe(true);
      const resolved = ValueConstraintResolver.resolveField(field, registry);
      expect(resolved).not.toBe(field);
      expect(resolved.isUnresolvedValueConstraint()).toBe(false);
      expect(resolved.valueConstraintResolved).toBe(true);
      expect(resolved.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(resolved.at_id.getValue()).toBe(FIELD_ID_A);
      expect(resolved.schema_name).toBe('Bound text');
      expect(resolved.valueConstraintRef?.equals(textDef.toReference())).toBe(true);
      expect(resolved.valueConstraints).toMatchObject({ minLength: 6, maxLength: 16, regex: '^SP-[A-Z0-9]+$' });
      expect(Object.isFrozen(resolved)).toBe(true);
      // The input stays unresolved: resolution never mutates its argument.
      expect(field.isUnresolvedValueConstraint()).toBe(true);
    });

    it.each<[string, ValueConstraint | undefined, ValueConstraintResolutionReason, string, string]>([
      [
        'an unknown pair',
        undefined,
        'UNKNOWN_REFERENCE',
        '/_valueConstraintRef/id',
        `Value constraint reference "${TEXT_VC_ID}" at version "1.2.2" could not be resolved.`,
      ],
      [
        'a draft revision',
        textDefinition(BiboStatus.DRAFT),
        'NOT_PUBLISHED',
        '/_valueConstraintRef/id',
        `Value constraint "${TEXT_VC_ID}" at version "1.2.2" is not published.`,
      ],
      [
        'a revision with another id',
        shortDef,
        'ID_MISMATCH',
        '/_valueConstraintRef/id',
        `Resolved value constraint id "${SHORT_VC_ID}" does not match requested "${TEXT_VC_ID}".`,
      ],
      [
        'a revision with another version',
        textDefinition(BiboStatus.PUBLISHED, '9.9.9'),
        'VERSION_MISMATCH',
        '/_valueConstraintRef/version',
        'Resolved value constraint version "9.9.9" does not match requested "1.2.2".',
      ],
    ])('rejects a registry answering with %s', (_label, answer, reason, path, message) => {
      const lying: ValueConstraintRegistry = { get: () => answer };
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveField(unresolvedText(textDef.toReference()), lying),
        reason,
        path,
      );
      expect(error.message).toBe(message);
    });

    it('enforces the dependency limit before any lookup', () => {
      let lookups = 0;
      const counting: ValueConstraintRegistry = {
        get: (id, version) => {
          lookups++;
          return registry.get(id, version);
        },
      };
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveField(unresolvedText(textDef.toReference()), counting, { maxDependencies: 0 }),
        'DEPENDENCY_LIMIT_EXCEEDED',
        '/_valueConstraintRef',
      );
      expect(error.message).toBe(`Value constraint dependency limit (0) exceeded while resolving ${TEXT_VC_ID}@1.2.2.`);
      expect(lookups).toBe(0);
      expect(
        ValueConstraintResolver.resolveField(unresolvedText(textDef.toReference()), counting, { maxDependencies: 1 })
          .valueConstraintResolved,
      ).toBe(true);
      expect(lookups).toBe(1);
    });

    it('rejects a text default that violates the projected length bounds', () => {
      const field = unresolvedText(shortDef.toReference(), null, 'TOO-LONG');
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveField(field, registry),
        'INVALID_DEFAULT',
        '/_valueConstraints/defaultValue',
      );
      expect(error.message).toMatch(/Longer than the maximum 4/);
      expect(
        ValueConstraintResolver.resolveField(unresolvedText(shortDef.toReference(), null, 'AB'), registry).valueConstraints,
      ).toMatchObject({
        defaultValue: 'AB',
        minLength: 2,
        maxLength: 4,
      });
    });
  });

  describe('projectToField', () => {
    it('binds an unbound field to the definition reference', () => {
      const field = inlineText('Collection code');
      const projected = ValueConstraintResolver.projectToField(field, textDef);
      expect(field.valueConstraintRef).toBeNull();
      expect(projected.valueConstraintRef?.equals(textDef.toReference())).toBe(true);
      expect(projected.valueConstraintResolved).toBe(true);
      expect(projected.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(projected.schema_name).toBe('Collection code');
      expect(() => ValueConstraintResolver.verifyFieldProjection(projected, registry)).not.toThrow();
    });

    it('reports the draft status of an unpublished definition at the given path', () => {
      const error = expectResolutionError(
        () => ValueConstraintResolver.projectToField(inlineText(), textDefinition(BiboStatus.DRAFT), '/properties/code'),
        'NOT_PUBLISHED',
        '/properties/code/_valueConstraintRef/id',
      );
      expect(error.message).toMatch(new RegExp(`^Value constraint "${TEXT_VC_ID}" is not published \\(status: "[^"]+"\\)\\.$`));
    });

    it.each<[string, () => ValueConstraintReference, ValueConstraintResolutionReason, string, string]>([
      [
        'another id',
        () => shortDef.toReference(),
        'ID_MISMATCH',
        '/p/_valueConstraintRef/id',
        `Resolved value constraint id "${TEXT_VC_ID}" does not match requested "${SHORT_VC_ID}".`,
      ],
      [
        'another version',
        () => ValueConstraintReference.of(TEXT_VC_ID, '1.2.3'),
        'VERSION_MISMATCH',
        '/p/_valueConstraintRef/version',
        'Resolved value constraint version "1.2.2" does not match requested "1.2.3".',
      ],
    ])('rejects a definition when the field is bound to %s', (_label, makeRef, reason, path, message) => {
      const error = expectResolutionError(
        () => ValueConstraintResolver.projectToField(unresolvedText(makeRef()), textDef, '/p'),
        reason,
        path,
      );
      expect(error.message).toBe(message);
    });

    it.each<[string, () => TemplateField, ValueConstraint]>([
      ['Text', inlineText, numericDef],
      ['Text', inlineText, branchDef],
      ['Numeric', inlineNumeric, textDef],
      ['Numeric', inlineNumeric, branchDef],
      ['Controlled-term', inlineControlled, textDef],
      ['Controlled-term', inlineControlled, numericDef],
    ])('refuses to bind a %s field to an incompatible datatype', (kind, makeField, def) => {
      const error = expectResolutionError(
        () => ValueConstraintResolver.projectToField(makeField(), def, '/properties/f'),
        'INCOMPATIBLE_DATATYPE',
        '/properties/f/_valueConstraintRef',
      );
      expect(error.message).toBe(`${kind} field cannot bind a ${def.rules.datatype.getValue()} value constraint.`);
    });

    it.each<[string, () => TemplateField]>([
      ['email', () => CedarBuilders.emailFieldBuilder().withSchemaName('Email').withSchemaDescription('Contact').build()],
      ['text area', () => CedarBuilders.textAreaBuilder().withSchemaName('Notes').withSchemaDescription('Free text').build()],
    ])('refuses to bind an unsupported %s field', (_label, makeField) => {
      const field = makeField();
      const error = expectResolutionError(
        () => ValueConstraintResolver.projectToField(field, textDef),
        'UNSUPPORTED_FIELD_TYPE',
        '/_valueConstraintRef',
      );
      expect(error.message).toBe(`Field type "${field.cedarFieldType.getValue()}" does not support value constraint bindings.`);
    });

    it.each([
      ValueConstraintDatatype.INT,
      ValueConstraintDatatype.LONG,
      ValueConstraintDatatype.SHORT,
      ValueConstraintDatatype.BYTE,
      ValueConstraintDatatype.FLOAT,
      ValueConstraintDatatype.DOUBLE,
      ValueConstraintDatatype.DECIMAL,
    ])('normalizes numberType from datatype %s', (datatype) => {
      const def = numericDefinition(datatype, null);
      const projected = ValueConstraintResolver.projectToField(inlineNumeric(), def);
      expect(projected.valueConstraints).toMatchObject({ numberType: datatype.toNumberType(), decimalPlaces: null, unitOfMeasure: '%' });
      expect(() => ValueConstraintResolver.verifyFieldProjection(projected, ValueConstraintResolver.registryFrom([def]))).not.toThrow();
    });

    it('projects coded arrays and clears legacy actions on a controlled-term field', () => {
      const mixed = CedarBuilders.valueConstraintBuilder()
        .withAtId(BRANCH_VC_ID)
        .withSchemaName('Mixed')
        .withSchemaDescription('All coded kinds')
        .withStatus(BiboStatus.PUBLISHED)
        .withVersion('3.0.0')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addOntology(ontology())
        .addClass(ontologyClass())
        .addBranch(branch())
        .build();
      const projected = ValueConstraintResolver.projectToField(inlineControlled(), mixed);
      const vc = projected.valueConstraints as unknown as Record<string, unknown[]>;
      expect([vc.ontologies.length, vc.classes.length, vc.branches.length, vc.actions.length]).toEqual([1, 1, 1, 0]);
      expect(() => ValueConstraintResolver.verifyFieldProjection(projected, ValueConstraintResolver.registryFrom([mixed]))).not.toThrow();
    });
  });

  describe('verifyFieldProjection', () => {
    it('accepts an unbound field without consulting the registry', () => {
      const untouched: ValueConstraintRegistry = {
        get: () => {
          throw new Error('registry must not be consulted');
        },
      };
      expect(() => ValueConstraintResolver.verifyFieldProjection(inlineText(), untouched)).not.toThrow();
    });

    it.each([
      ['', '/_valueConstraints', 'Bound field at "/" is unresolved and carries no verified rule projection.'],
      [
        '/properties/code',
        '/properties/code/_valueConstraints',
        'Bound field at "/properties/code" is unresolved and carries no verified rule projection.',
      ],
    ])('rejects an unresolved bound field at path "%s"', (path, errorPath, message) => {
      const error = expectVerificationError(
        () => ValueConstraintResolver.verifyFieldProjection(unresolvedText(textDef.toReference()), registry, path),
        errorPath,
      );
      expect(error.message).toBe(message);
    });

    it('propagates lookup failures with the field path', () => {
      const bound = CedarBuilders.textFieldBuilder()
        .withSchemaName('S')
        .withSchemaDescription('S')
        .withBoundValueConstraint(textDef)
        .build();
      expectResolutionError(
        () => ValueConstraintResolver.verifyFieldProjection(bound, new MapValueConstraintRegistry(), '/properties/s'),
        'UNKNOWN_REFERENCE',
        '/properties/s/_valueConstraintRef/id',
      );
    });

    it('rejects an unsupported bound field kind through projection', () => {
      const email = CedarBuilders.emailFieldBuilder().withSchemaName('Email').withSchemaDescription('Contact').build();
      const forged = ModelCopies.withChanges(email, { valueConstraintRef: textDef.toReference(), valueConstraintResolved: true } as never);
      expectResolutionError(
        () => ValueConstraintResolver.verifyFieldProjection(forged, registry),
        'UNSUPPORTED_FIELD_TYPE',
        '/_valueConstraintRef',
      );
    });

    describe('text snapshot drift', () => {
      const boundField = () =>
        CedarBuilders.textFieldBuilder().withSchemaName('S').withSchemaDescription('S').withBoundValueConstraint(textDef).build();
      const donor = (min: number, max: number, regex: string | null) => {
        const builder = CedarBuilders.textFieldBuilder()
          .withSchemaName('D')
          .withSchemaDescription('D')
          .withMinLength(min)
          .withMaxLength(max);
        if (regex !== null) builder.withRegex(regex);
        return builder.build();
      };

      it.each<[string, TemplateField, string, string]>([
        ['maxLength', donor(6, 20, '^SP-[A-Z0-9]+$'), 'maxLength', 'Projected maxLength (20) does not match definition (16).'],
        ['regex', donor(6, 16, '^SP-[0-9]+$'), 'regex', 'Projected regex (^SP-[0-9]+$) does not match definition (^SP-[A-Z0-9]+$).'],
        ['missing regex', donor(6, 16, null), 'regex', 'Projected regex (null) does not match definition (^SP-[A-Z0-9]+$).'],
      ])('detects altered %s', (_label, donorField, key, message) => {
        const error = expectVerificationError(
          () => ValueConstraintResolver.verifyFieldProjection(withRulesOf(boundField(), donorField), registry, '/properties/s'),
          `/properties/s/_valueConstraints/${key}`,
        );
        expect(error.message).toBe(message);
      });

      it('ignores a changed field-local default', () => {
        const sameRules = CedarBuilders.textFieldBuilder()
          .withSchemaName('D')
          .withSchemaDescription('D')
          .withMinLength(6)
          .withMaxLength(16)
          .withRegex('^SP-[A-Z0-9]+$')
          .withDefaultValue('SP-A12')
          .build();
        const withDefault = withRulesOf(boundField(), sameRules);
        expect(() => ValueConstraintResolver.verifyFieldProjection(withDefault, registry)).not.toThrow();
      });
    });

    describe('numeric snapshot drift', () => {
      const boundField = () =>
        CedarBuilders.numericFieldBuilder().withSchemaName('N').withSchemaDescription('N').withBoundValueConstraint(numericDef).build();
      const donor = (numberType: NumberType, min: number, max: number, decimalPlaces: number | null) =>
        CedarBuilders.numericFieldBuilder()
          .withSchemaName('D')
          .withSchemaDescription('D')
          .withNumberType(numberType)
          .withMinValue(min)
          .withMaxValue(max)
          .withDecimalPlaces(decimalPlaces)
          .withUnitOfMeasure('%')
          .build();

      it.each<[string, TemplateField, string, string | RegExp]>([
        [
          'numberType',
          donor(NumberType.INT, 0, 100, null),
          'numberType',
          `Projected numberType (${String(NumberType.INT.getValue())}) does not match definition (${String(NumberType.DECIMAL.getValue())}).`,
        ],
        ['minValue', donor(NumberType.DECIMAL, -1, 100, 1), 'minValue', /^Projected minValue \(-1\) does not match definition \(0\)\.$/],
        ['maxValue', donor(NumberType.DECIMAL, 0, 99, 1), 'maxValue', /^Projected maxValue \(99\) does not match definition \(100\)\.$/],
        ['decimalPlace', donor(NumberType.DECIMAL, 0, 100, 2), 'decimalPlace', 'Projected decimalPlace (2) does not match definition (1).'],
      ])('detects altered %s', (_label, donorField, key, message) => {
        const error = expectVerificationError(
          () => ValueConstraintResolver.verifyFieldProjection(withRulesOf(boundField(), donorField), registry),
          `/_valueConstraints/${key}`,
        );
        expect(error.message).toMatch(message);
      });

      it('accepts an untouched numeric projection', () => {
        expect(() =>
          ValueConstraintResolver.verifyFieldProjection(withRulesOf(boundField(), donor(NumberType.DECIMAL, 0, 100, 1)), registry),
        ).not.toThrow();
      });
    });

    describe('controlled-term snapshot drift', () => {
      const boundField = () =>
        CedarBuilders.controlledTermFieldBuilder()
          .withSchemaName('C')
          .withSchemaDescription('C')
          .withBoundValueConstraint(branchDef)
          .build();
      const donor = () => CedarBuilders.controlledTermFieldBuilder().withSchemaName('D').withSchemaDescription('D');

      it.each<[string, () => TemplateField, string]>([
        [
          'ontologies',
          () => donor().addOntology(ontology()).addBranch(branch()).build(),
          'Projected ontologies do not match the bound value constraint definition.',
        ],
        [
          'classes',
          () => donor().addClass(ontologyClass()).addBranch(branch()).build(),
          'Projected classes do not match the bound value constraint definition.',
        ],
        ['branches', () => donor().addBranch(branch(3)).build(), 'Projected branches do not match the bound value constraint definition.'],
      ])('detects altered %s', (key, makeDonor, message) => {
        const error = expectVerificationError(
          () => ValueConstraintResolver.verifyFieldProjection(withRulesOf(boundField(), makeDonor()), registry, '/properties/cell'),
          `/properties/cell/_valueConstraints/${key}`,
        );
        expect(error.message).toBe(message);
      });

      it('accepts an equal snapshot built independently', () => {
        expect(() =>
          ValueConstraintResolver.verifyFieldProjection(withRulesOf(boundField(), donor().addBranch(branch()).build()), registry),
        ).not.toThrow();
      });
    });
  });

  describe('verifyArtifactProjections', () => {
    const boundText = () =>
      CedarBuilders.textFieldBuilder().withSchemaName('S').withSchemaDescription('S').withBoundValueConstraint(textDef).build();

    it('enforces maxDepth with the path of the first node beyond it', () => {
      const nested = template([['group', element([['code', boundText()]])]]);
      expectResolutionError(
        () => ValueConstraintResolver.verifyArtifactProjections(nested, registry, { maxDepth: 1 }),
        'DEPTH_LIMIT_EXCEEDED',
        '/properties/group/properties/code',
      );
      const error = expectResolutionError(
        () => ValueConstraintResolver.verifyArtifactProjections(nested, registry, { maxDepth: 0 }),
        'DEPTH_LIMIT_EXCEEDED',
        '/properties/group',
      );
      expect(error.message).toBe('Schema nesting depth exceeded limit 0.');
      expect(() => ValueConstraintResolver.verifyArtifactProjections(nested, registry, { maxDepth: 2 })).not.toThrow();
    });

    it('verifies a bare field at depth zero and reports nested drift with its full path', () => {
      expect(() => ValueConstraintResolver.verifyArtifactProjections(boundText(), registry, { maxDepth: 0 })).not.toThrow();
      const drifted = withRulesOf(
        boundText(),
        CedarBuilders.textFieldBuilder()
          .withSchemaName('D')
          .withSchemaDescription('D')
          .withMinLength(6)
          .withMaxLength(20)
          .withRegex('^SP-[A-Z0-9]+$')
          .build(),
      );
      expectVerificationError(
        () => ValueConstraintResolver.verifyArtifactProjections(element([['code', drifted]]), registry),
        '/properties/code/_valueConstraints/maxLength',
      );
    });
  });

  describe('resolveTemplate and resolveTemplateElement', () => {
    it('returns containers without bound descendants unchanged', () => {
      const plainElement = element([['notes', inlineText('Notes')]]);
      const plainTemplate = template([['group', plainElement]]);
      expect(ValueConstraintResolver.resolveTemplateElement(plainElement, registry)).toBe(plainElement);
      expect(ValueConstraintResolver.resolveTemplate(plainTemplate, registry)).toBe(plainTemplate);
    });

    it('locates a missing definition relative to the standalone element', () => {
      const group = element([['code', unresolvedText(textDef.toReference())]]);
      expectResolutionError(
        () => ValueConstraintResolver.resolveTemplateElement(group, new MapValueConstraintRegistry()),
        'UNKNOWN_REFERENCE',
        '/properties/code/_valueConstraintRef/id',
      );
    });

    it('resolves a standalone element and raises it to the extended model version', () => {
      const group = element([
        ['code', unresolvedText(textDef.toReference())],
        ['notes', inlineText('Notes')],
      ]);
      const resolved = ValueConstraintResolver.resolveTemplateElement(group, registry);
      expect(resolved.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(resolved.requiresExtendedModelVersion()).toBe(true);
      const code = resolved.getChild('code') as TemplateField;
      expect(code.isUnresolvedValueConstraint()).toBe(false);
      expect(code.valueConstraints).toMatchObject({ minLength: 6, maxLength: 16 });
      expect((resolved.getChild('notes') as TemplateField).valueConstraintRef).toBeNull();
      expect(() => ValueConstraintResolver.verifyArtifactProjections(resolved, registry)).not.toThrow();
    });

    it.each<[string, number, string]>([
      ['root', -1, '/'],
      ['nested element', 0, '/properties/group'],
    ])('rejects nesting beyond maxDepth at the %s', (_label, maxDepth, path) => {
      const nested = template([['group', element([['code', unresolvedText(textDef.toReference())]])]]);
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(nested, registry, { maxDepth }),
        'DEPTH_LIMIT_EXCEEDED',
        path,
      );
      expect(error.message).toBe(`Schema nesting depth exceeded limit ${maxDepth}.`);
    });

    it('counts distinct pairs toward the dependency limit and reports the first excess child', () => {
      const repeated = template([
        ['first', unresolvedText(textDef.toReference())],
        ['second', unresolvedText(textDef.toReference())],
      ]);
      expect(ValueConstraintResolver.resolveTemplate(repeated, registry, { maxDependencies: 1 }).requiresExtendedModelVersion()).toBe(true);

      const distinct = template([
        ['code', unresolvedText(textDef.toReference())],
        ['viability', unresolvedNumeric(numericDef.toReference())],
      ]);
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(distinct, registry, { maxDependencies: 1 }),
        'DEPENDENCY_LIMIT_EXCEEDED',
        '/properties/viability/_valueConstraintRef',
      );
      expect(error.message).toBe(`Value constraint dependency limit (1) exceeded while resolving ${NUMERIC_VC_ID}@1.3.3.`);
    });

    it('reports a nested reference to another version with its full child path', () => {
      const nested = template([['group', element([['code', unresolvedText(ValueConstraintReference.of(TEXT_VC_ID, '7.0.0'))]])]]);
      expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(nested, registry),
        'VERSION_MISMATCH',
        '/properties/group/properties/code/_valueConstraintRef/version',
      );
    });

    it('reports an unknown nested reference with its full child path', () => {
      const nested = template([['group', element([['code', unresolvedText(ValueConstraintReference.of(TEXT_VC_ID, '7.0.0'))]])]]);
      const error = expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(nested, ValueConstraintResolver.registryFrom([])),
        'UNKNOWN_REFERENCE',
        '/properties/group/properties/code/_valueConstraintRef/id',
      );
      expect(error.message).toBe(`Value constraint reference "${TEXT_VC_ID}" at version "7.0.0" could not be resolved.`);
    });

    it('reports an invalid numeric default with the child path', () => {
      const withBadDefault = template([['viability', unresolvedNumeric(numericDef.toReference(), 150)]]);
      expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(withBadDefault, registry),
        'INVALID_DEFAULT',
        '/properties/viability/_valueConstraints/defaultValue',
      );
    });

    it('reports an incompatible nested binding with the child path', () => {
      const mismatched = template([['viability', unresolvedNumeric(textDef.toReference())]]);
      expectResolutionError(
        () => ValueConstraintResolver.resolveTemplate(mismatched, registry),
        'INCOMPATIBLE_DATATYPE',
        '/properties/viability/_valueConstraintRef',
      );
    });
  });

  describe('assertBindingsPreserved', () => {
    let ref: ValueConstraintReference;
    beforeEach(() => {
      ref = textDef.toReference();
    });

    it('reports a detached bare field at the caller-supplied path', () => {
      const bound = unresolvedText(ref, FIELD_ID_A);
      const error = captureError(() => ValueConstraintResolver.assertBindingsPreserved(bound, inlineText(), '/properties/code'));
      expect(error).toBeInstanceOf(ValueConstraintUpdateError);
      expect((error as ValueConstraintUpdateError).name).toBe('ValueConstraintUpdateError');
      expect((error as ValueConstraintUpdateError).path).toBe('/properties/code/_valueConstraintRef');
      expect((error as ValueConstraintUpdateError).message).toBe(
        `Silent detachment of value constraint reference (${ref.key()}) is not permitted on a retained field.`,
      );
    });

    it.each<[string, () => Template, () => Template]>([
      ['adding a binding', () => template([['code', inlineText()]]), () => template([['code', unresolvedText(ref)]])],
      [
        'removing a bound field',
        () => template([['code', unresolvedText(ref, FIELD_ID_A)]]),
        () => template([['notes', inlineText('Notes')]]),
      ],
      [
        'keeping a binding on a field without id',
        () => template([['code', unresolvedText(ref)]]),
        () => template([['code', unresolvedText(ref)]]),
      ],
      [
        'renaming a field with a new id',
        () => template([['code', unresolvedText(ref, FIELD_ID_A)]]),
        () => template([['renamed', unresolvedText(ref, FIELD_ID_B)]]),
      ],
      [
        'renaming one of two unbound duplicates',
        () =>
          template([
            ['a', unresolvedText(ref, FIELD_ID_A)],
            ['b', CedarBuilders.textFieldBuilder().withAtId(FIELD_ID_B).withSchemaName('B').withSchemaDescription('B').build()],
            ['c', CedarBuilders.textFieldBuilder().withAtId(FIELD_ID_B).withSchemaName('B').withSchemaDescription('B').build()],
          ]),
        () =>
          template([
            ['a', unresolvedText(ref, FIELD_ID_A)],
            ['z', CedarBuilders.textFieldBuilder().withAtId(FIELD_ID_B).withSchemaName('B').withSchemaDescription('B').build()],
          ]),
      ],
    ])('permits %s', (_label, before, after) => {
      expect(() => ValueConstraintResolver.assertBindingsPreserved(before(), after())).not.toThrow();
    });

    it.each<[string, () => Template, () => Template, string]>([
      [
        'detaching an id-less field kept at the same key',
        () => template([['code', unresolvedText(ref)]]),
        () => template([['code', inlineText()]]),
        '/properties/code/_valueConstraintRef',
      ],
      [
        'detaching a field moved into a new element',
        () => template([['code', unresolvedText(ref, FIELD_ID_A)]]),
        () =>
          template([
            [
              'group',
              element([
                ['code', CedarBuilders.textFieldBuilder().withAtId(FIELD_ID_A).withSchemaName('C').withSchemaDescription('C').build()],
              ]),
            ],
          ]),
        '/properties/group/properties/code/_valueConstraintRef',
      ],
    ])('rejects %s', (_label, before, after, path) => {
      const error = captureError(() => ValueConstraintResolver.assertBindingsPreserved(before(), after()));
      expect(error).toBeInstanceOf(ValueConstraintUpdateError);
      expect((error as ValueConstraintUpdateError).path).toBe(path);
    });
  });
});
