import {
  BiboStatus,
  BioportalTermType,
  CedarBuilders,
  CedarReaders,
  ControlledTermClassBuilder,
  InstanceValidator,
  Iri,
  NumberType,
  TemporalGranularity,
  ValueConstraintDatatype,
  ValueConstraintResolver,
} from '../../../../../../src/index';

describe('Resolved constraints in repeated elements', () => {
  const vcBase = (n: string, dt: ValueConstraintDatatype) =>
    CedarBuilders.valueConstraintBuilder()
      .withAtId(`https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-00000000000${n}`)
      .withSchemaName(`VC ${n}`)
      .withStatus(BiboStatus.PUBLISHED)
      .withVersion('1.0.0')
      .withDatatype(dt);

  const textVc = vcBase('1', ValueConstraintDatatype.STRING).withMinLength(4).build();
  const numVc = vcBase('2', ValueConstraintDatatype.fromNumberType(NumberType.INT)).withMinValue(0).withMaxValue(10).build();
  const dateVc = vcBase('3', ValueConstraintDatatype.DATE).build();
  const iriVc = vcBase('4', ValueConstraintDatatype.IRI)
    .addClass(
      new ControlledTermClassBuilder()
        .withSource('CL')
        .withLabel('epithelial cell')
        .withType(BioportalTermType.ONTOLOGY_CLASS)
        .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000066'))
        .withPrefLabel('epithelial cell')
        .build(),
    )
    .build();

  // Resolve inside a test so a broken binding fails that case without aborting suite discovery.
  const makeTemplate = () => {
    const code = CedarBuilders.textFieldBuilder().withSchemaName('Code').withValueConstraintRef(textVc.toReference()).build();
    const score = CedarBuilders.numericFieldBuilder().withSchemaName('Score').withValueConstraintRef(numVc.toReference()).build();
    const when = CedarBuilders.temporalFieldBuilder()
      .withSchemaName('When')
      .withTemporalGranularity(TemporalGranularity.DAY)
      .withValueConstraintRef(dateVc.toReference())
      .build();
    const term = CedarBuilders.controlledTermFieldBuilder().withSchemaName('Term').withValueConstraintRef(iriVc.toReference()).build();

    const group = CedarBuilders.templateElementBuilder()
      .withSchemaName('Group')
      .addChild(code, code.createDeploymentBuilder('codes').withMultiInstance(true).withMinItems(1).withRequiredValue(true).build())
      .addChild(score, score.createDeploymentBuilder('score').withRequiredValue(true).build())
      .addChild(when, when.createDeploymentBuilder('when').withRequiredValue(true).build())
      .addChild(term, term.createDeploymentBuilder('term').withRequiredValue(true).build())
      .build();

    return CedarBuilders.templateBuilder()
      .withSchemaName('BoundInstanceTest')
      .addChild(group, group.createDeploymentBuilder('groups').withMultiInstance(true).withMinItems(1).build())
      .build();
  };
  const resolveTemplate = () =>
    ValueConstraintResolver.resolveTemplate(makeTemplate(), ValueConstraintResolver.registryFrom([textVc, numVc, dateVc, iriVc]));

  const validateDoc = (groupDoc: object, definition = resolveTemplate()) => {
    const inst = CedarReaders.json()
      .getFebruary2024()
      .getTemplateInstanceReader()
      .readFromObject({ '@context': {}, groups: [{ '@context': {}, ...groupDoc }] } as any, undefined as never).instance;
    return InstanceValidator.validateReport(inst, definition);
  };

  it('reports unresolved references without attempting to write the template', () => {
    const report = validateDoc({ codes: [], score: {}, when: {}, term: {} }, makeTemplate());
    expect(report.canSave).toBe(false);
    expect(
      report.findings
        .filter((finding) => finding.code === 'templateConstraint')
        .map((finding) => finding.path)
        .sort(),
    ).toEqual(['/groups/0/codes', '/groups/0/score', '/groups/0/term', '/groups/0/when']);
  });

  it('takes requiredness from each use of the same inline field', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Note').build();
    const definition = CedarBuilders.templateBuilder()
      .withSchemaName('Notes')
      .addChild(field, field.createDeploymentBuilder('required').withRequiredValue(true).build())
      .addChild(field, field.createDeploymentBuilder('optional').withRequiredValue(false).build())
      .build();
    const instance = CedarReaders.json()
      .getFebruary2024()
      .getTemplateInstanceReader()
      .readFromObject({ '@context': {}, required: { '@value': null }, optional: { '@value': null } } as any, undefined as never).instance;
    const report = InstanceValidator.validateReport(instance, definition);
    expect(report.canSave).toBe(true);
    expect(report.findings).toEqual([expect.objectContaining({ code: 'required', category: 'completeness', path: '/required/@value' })]);
  });

  it('accepts valid values without claiming that terminology membership was checked', () => {
    const valid = validateDoc({
      codes: [{ '@value': 'ABCD' }],
      score: { '@value': '5', '@type': 'xsd:int' },
      when: { '@value': '2026-02-28', '@type': 'xsd:date' },
      term: { '@id': 'http://purl.obolibrary.org/obo/CL_0000066', 'rdfs:label': 'epithelial cell' },
    });
    expect(valid.canSave).toBe(true);
    expect(valid.findings).toEqual([expect.objectContaining({ code: 'semanticNotChecked' })]);
  });

  it('locates invalid entries by field and array index', () => {
    const invalidEntry = validateDoc({
      codes: [{ '@value': 'ABCD' }, { '@value': 'AB' }],
      score: { '@value': '11', '@type': 'xsd:int' },
      when: { '@value': '2026-02-30', '@type': 'xsd:date' },
      term: { '@id': 'not-an-iri' },
    });
    expect(invalidEntry.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'minLength', path: '/groups/0/codes/1/@value' }),
        expect.objectContaining({ code: 'maxValue', path: '/groups/0/score/@value' }),
        expect.objectContaining({ code: 'temporalCalendar', path: '/groups/0/when/@value' }),
        expect.objectContaining({ code: 'iriMalformed', path: '/groups/0/term/@id' }),
      ]),
    );

    expect(invalidEntry.canSave).toBe(false);
  });

  it('reports each missing answer without blocking a draft save', () => {
    const unfilledRequired = validateDoc({
      codes: [{ '@value': null }],
      score: { '@value': null, '@type': 'xsd:int' },
      when: { '@value': null, '@type': 'xsd:date' },
      term: {},
    });
    expect(unfilledRequired.canSave).toBe(true);
    expect(unfilledRequired.isValid).toBe(false);
    expect(unfilledRequired.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'required', path: '/groups/0/codes/0/@value' }),
        expect.objectContaining({ code: 'required', path: '/groups/0/score/@value' }),
        expect.objectContaining({ code: 'required', path: '/groups/0/when/@value' }),
        expect.objectContaining({ code: 'required', path: '/groups/0/term/@id' }),
      ]),
    );
  });
});
