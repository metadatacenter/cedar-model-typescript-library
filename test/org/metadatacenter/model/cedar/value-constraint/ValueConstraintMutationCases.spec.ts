import {
  BiboStatus,
  BioportalTermType,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ControlledTermActionBuilder,
  ControlledTermBranchBuilder,
  Iri,
  JsonNode,
  SchemaVersion,
  Template,
  TemplateElement,
  TemplateField,
  TemporalGranularity,
  TimeFormat,
  ValueConstraint,
  ValueConstraintDatatype,
  ValueConstraintReference,
  ValueConstraintResolutionError,
  ValueConstraintResolver as Resolver,
  ValueConstraintUpdateError,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';

// Targets resolver behavior that the seeded and edge-case suites leave unchecked: the time zone
// a bound temporal default may carry, legacy actions on a bound controlled-term snapshot, the
// model version of a template whose binding sits in a nested element, and binding guards for a
// field used twice in one template.

const TEXT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/30000000-0000-4000-8000-000000000001';
const DATETIME_VC_ID = 'https://repo.metadatacenter.org/value-constraints/30000000-0000-4000-8000-000000000002';
const CELL_VC_ID = 'https://repo.metadatacenter.org/value-constraints/30000000-0000-4000-8000-000000000003';
const SPECIMEN_FIELD_ID = 'https://repo.metadatacenter.org/template-fields/50000000-0000-4000-8000-000000000001';

function published(id: string, name: string) {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(id)
    .withSchemaName(name)
    .withSchemaDescription(`${name} rules`)
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.0.0');
}

const textDef: ValueConstraint = published(TEXT_VC_ID, 'Specimen code')
  .withDatatype(ValueConstraintDatatype.STRING)
  .withMinLength(4)
  .withMaxLength(12)
  .withRegex('^SP-[0-9]+$')
  .build();
const dateTimeDef: ValueConstraint = published(DATETIME_VC_ID, 'Collection time').withDatatype(ValueConstraintDatatype.DATETIME).build();
const epithelialBranch = new ControlledTermBranchBuilder()
  .withSource('Cell Ontology')
  .withAcronym('CL')
  .withName('epithelial cell')
  .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000066'))
  .withMaxDepth(2)
  .build();
const cellDef: ValueConstraint = published(CELL_VC_ID, 'Epithelial cell type')
  .withDatatype(ValueConstraintDatatype.IRI)
  .addBranch(epithelialBranch)
  .build();
let registry: ReturnType<typeof Resolver.registryFrom>;
beforeEach(() => {
  registry = Resolver.registryFrom([textDef, dateTimeDef, cellDef]);
});

function isObject(value: unknown): value is JsonNode {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function objectAt(node: JsonNode, key: string): JsonNode {
  const value = node[key];
  if (!isObject(value)) throw new Error(`Expected an object at "${key}".`);
  return value;
}

function captureError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the call to throw.');
}

function expectErrorAt<E extends { path: string }>(fn: () => unknown, type: new (...args: never[]) => E, path: string): E {
  const error = captureError(fn);
  if (!(error instanceof type)) throw new Error(`Expected ${type.name}, got ${String(error)}`);
  expect(error.path).toBe(path);
  return error;
}

function collectionTime(timezoneEnabled: boolean, defaultValue: string): TemplateField {
  return CedarBuilders.temporalFieldBuilder()
    .withSchemaName('Collected at')
    .withSchemaDescription('When the specimen was collected')
    .withTemporalGranularity(TemporalGranularity.SECOND)
    .withInputTimeFormat(TimeFormat.H24)
    .withTimezoneEnabled(timezoneEnabled)
    .withDefaultValue(defaultValue)
    .withValueConstraintRef(dateTimeDef.toReference())
    .build();
}

function specimenCode(ref: ValueConstraintReference | null): TemplateField {
  const builder = CedarBuilders.textFieldBuilder()
    .withAtId(SPECIMEN_FIELD_ID)
    .withSchemaName('Specimen code')
    .withSchemaDescription('Laboratory specimen code');
  if (ref !== null) builder.withValueConstraintRef(ref);
  return builder.build();
}

function group(children: Array<[string, TemplateField | TemplateElement]>): TemplateElement {
  const builder = CedarBuilders.templateElementBuilder().withSchemaName('Specimen').withSchemaDescription('Specimen details');
  for (const [name, child] of children) builder.addChild(child, child.createDeploymentBuilder(name).build());
  return builder.build();
}

function protocol(children: Array<[string, TemplateField | TemplateElement]>): Template {
  const builder = CedarBuilders.templateBuilder().withSchemaName('Biopsy protocol').withSchemaDescription('Biopsy intake');
  for (const [name, child] of children) builder.addChild(child, child.createDeploymentBuilder(name).build());
  return builder.build();
}

describe('ValueConstraintResolver mutation cases', () => {
  describe('bound temporal defaults', () => {
    const offsetDefault = '2026-07-01T10:30:00Z';

    it('keeps an offset default when the field enables a time zone', () => {
      const resolved = Resolver.resolveField(collectionTime(true, offsetDefault), registry);
      expect(resolved.valueConstraints).toMatchObject({
        temporalType: ValueConstraintDatatype.DATETIME.toTemporalType(),
        defaultValue: offsetDefault,
      });
      expect(() => Resolver.verifyFieldProjection(resolved, registry)).not.toThrow();
    });

    it('refuses an offset default when the field disables the time zone, at the nested child path', () => {
      expectErrorAt(
        () => Resolver.resolveField(collectionTime(false, offsetDefault), registry),
        ValueConstraintResolutionError,
        '/_valueConstraints/defaultValue',
      );
      const nested = protocol([['specimen', group([['collectedAt', collectionTime(false, offsetDefault)]])]]);
      const error = expectErrorAt(
        () => Resolver.resolveTemplate(nested, registry),
        ValueConstraintResolutionError,
        '/properties/specimen/properties/collectedAt/_valueConstraints/defaultValue',
      );
      expect(error.reason).toBe('INVALID_DEFAULT');
    });

    it('accepts the same default without an offset when the time zone is disabled', () => {
      expect(Resolver.resolveField(collectionTime(false, '2026-07-01T10:30:00'), registry).isUnresolvedValueConstraint()).toBe(false);
    });
  });

  describe('legacy actions on a bound controlled-term field', () => {
    const jsonWriters = CedarWriters.json().getStrict();
    const fieldReader = CedarReaders.json().getStrict().getTemplateFieldReader();
    const toJson = (field: TemplateField): JsonNode => jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);

    it('fails verification when a stored snapshot carries actions the definition never projects', () => {
      const bound = CedarBuilders.controlledTermFieldBuilder()
        .withSchemaName('Cell type')
        .withSchemaDescription('Observed epithelial cell type')
        .withBoundValueConstraint(cellDef)
        .build();
      // A legacy editor stores an action next to the branch; take its serialized form from an inline field.
      const legacyAction = new ControlledTermActionBuilder()
        .withAction('delete')
        .withTermUri(new Iri('http://purl.obolibrary.org/obo/CL_0000082'))
        .withSourceUri(new Iri('https://data.bioontology.org/ontologies/CL'))
        .withSource('CL')
        .withType(BioportalTermType.ONTOLOGY_CLASS)
        .build();
      const inline = CedarBuilders.controlledTermFieldBuilder()
        .withSchemaName('Cell type')
        .withSchemaDescription('Observed epithelial cell type')
        .addBranch(epithelialBranch)
        .addAction(legacyAction)
        .build();
      const actions = objectAt(toJson(inline), '_valueConstraints').actions;
      expect(Array.isArray(actions) && actions.length).toBe(1);

      const stored = structuredClone(toJson(bound));
      objectAt(stored, '_valueConstraints').actions = actions;
      const reread = fieldReader.readFromObject(stored).field;
      expect(reread.valueConstraintRef?.equals(cellDef.toReference())).toBe(true);
      const error = expectErrorAt(
        () => Resolver.verifyFieldProjection(reread, registry, '/properties/cellType'),
        ValueConstraintVerificationError,
        '/properties/cellType/_valueConstraints/actions',
      );
      expect(error.message).toContain('legacy actions');
      // Re-resolving the stored field drops the actions and yields a verifiable projection.
      expect(() => Resolver.verifyFieldProjection(Resolver.resolveField(reread, registry), registry)).not.toThrow();
    });
  });

  describe('model version of nested bindings', () => {
    it('raises the enclosing template when the only binding sits in a nested element', () => {
      const unbound = CedarBuilders.textFieldBuilder().withSchemaName('Notes').withSchemaDescription('Free notes').build();
      const nested = protocol([
        ['notes', unbound],
        ['specimen', group([['code', specimenCode(textDef.toReference())]])],
      ]);
      expect(nested.schema_schemaVersion).not.toBe(SchemaVersion.EXTENDED);

      const resolved = Resolver.resolveTemplate(nested, registry);
      expect(resolved.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(resolved.getChild('specimen')?.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(() => Resolver.verifyArtifactProjections(resolved, registry)).not.toThrow();
    });
  });

  describe('binding guards for a field used twice', () => {
    let ref: ValueConstraintReference;
    beforeEach(() => {
      ref = textDef.toReference();
    });

    it('permits removing the bound use while the unbound use stays at its key', () => {
      const before = protocol([
        ['localCode', specimenCode(null)],
        ['sharedCode', specimenCode(ref)],
      ]);
      const after = protocol([['localCode', specimenCode(null)]]);
      expect(() => Resolver.assertBindingsPreserved(before, after)).not.toThrow();
    });

    it('refuses to guess which of a bound and an unbound use a renamed occurrence came from', () => {
      const before = protocol([
        ['localCode', specimenCode(null)],
        ['sharedCode', specimenCode(ref)],
      ]);
      const after = protocol([['code', specimenCode(null)]]);
      expectErrorAt(
        () => Resolver.assertBindingsPreserved(before, after),
        ValueConstraintUpdateError,
        '/properties/code/_valueConstraintRef',
      );
    });

    it('still detects detachment of the bound use when both uses keep their keys', () => {
      const before = protocol([
        ['localCode', specimenCode(null)],
        ['sharedCode', specimenCode(ref)],
      ]);
      const after = protocol([
        ['localCode', specimenCode(null)],
        ['sharedCode', specimenCode(null)],
      ]);
      expectErrorAt(
        () => Resolver.assertBindingsPreserved(before, after),
        ValueConstraintUpdateError,
        '/properties/sharedCode/_valueConstraintRef',
      );
      const kept = protocol([
        ['localCode', specimenCode(null)],
        ['sharedCode', specimenCode(ref)],
      ]);
      expect(() => Resolver.assertBindingsPreserved(before, kept)).not.toThrow();
    });
  });
});
