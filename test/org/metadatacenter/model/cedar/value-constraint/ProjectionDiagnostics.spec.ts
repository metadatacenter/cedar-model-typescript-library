import {
  BiboStatus,
  CedarBuilders,
  ModelCopies,
  PavVersion,
  TemporalGranularity,
  TemporalType,
  ValueConstraintDatatype as Kind,
  ValueConstraintReference as Reference,
  ValueConstraintResolutionError,
  ValueConstraintResolver as Resolver,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';

const id = 'https://repo.metadatacenter.org/value-constraints/88888888-1111-4111-8111-111111111111';

function definition(kind: Kind, version = '1.0.0') {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(id)
    .withVersion(version)
    .withSchemaName('Specimen')
    .withSchemaDescription('Specimen rules')
    .withStatus(BiboStatus.PUBLISHED)
    .withDatatype(kind);
}

function fails(action: () => unknown, path: string, message: RegExp, reason?: string) {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(reason ? ValueConstraintResolutionError : ValueConstraintVerificationError);
    expect(error).toMatchObject({ path, message: expect.stringMatching(message), ...(reason ? { reason } : {}) });
    return;
  }
  throw new Error('Expected a binding failure at ' + path);
}

describe('projection diagnostics at the point of use', () => {
  it('rejects a missing version and an inherited, null or undefined identifier at the exact input path', () => {
    expect(() => Reference.of(id, PavVersion.NULL, '/field')).toThrow('requires a version at "/field/version"');
    for (const node of [
      Object.assign(Object.create({ id }), { version: '1.0.0' }),
      { id: null, version: '1.0.0' },
      { id: undefined, version: '1.0.0' },
    ]) {
      expect(() => Reference.fromNode(node, '/field')).toThrow('Missing "id" in value constraint reference at "/field/id"');
    }
  });

  it('rechecks a Boolean default supplied outside the typed builder and preserves false', () => {
    const def = definition(Kind.BOOLEAN).build();
    const field = CedarBuilders.booleanFieldBuilder()
      .withSchemaName('Consent')
      .withSchemaDescription('Given')
      .withDefaultValue(false)
      .build();
    expect(Resolver.rebindField(field, def).valueConstraints.defaultValue).toBe(false);
    const bad = ModelCopies.withChanges(field, {
      valueConstraints: ModelCopies.withChanges(field.valueConstraints, { defaultValue: 'false' } as never),
    } as never);
    fails(
      () => Resolver.projectToField(bad, def, '/sample'),
      '/sample/_valueConstraints/defaultValue',
      /Boolean|boolean|true or false/,
      'INVALID_DEFAULT',
    );
    const expanded = ModelCopies.withChanges(Resolver.rebindField(field, def), {
      valueConstraints: ModelCopies.withChanges(field.valueConstraints, {
        booleanType: 'http://www.w3.org/2001/XMLSchema#boolean',
      } as never),
    } as never);
    const invalid = ModelCopies.withChanges(expanded, {
      valueConstraints: ModelCopies.withChanges(expanded.valueConstraints, { booleanType: 'xsd:string' } as never),
    } as never);
    fails(
      () => Resolver.verifyFieldProjection(invalid, Resolver.registryFrom([def]), '/consent'),
      '/consent/_valueConstraints/booleanType',
      /Expected xsd:boolean/,
      'INCOMPATIBLE_DATATYPE',
    );
    // Both compact and expanded Boolean type IRIs are valid.
    expect(() => Resolver.verifyFieldProjection(expanded, Resolver.registryFrom([def]))).not.toThrow();
  });

  it('names the missing publication status in the refusal', () => {
    const def = ModelCopies.withChanges(definition(Kind.STRING).build(), { bibo_status: BiboStatus.NULL } as never);
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Code').withSchemaDescription('Code').build();
    fails(
      () => Resolver.projectToField(field, def, '/code'),
      '/code/_valueConstraintRef/id',
      /not published .*status: "none"/,
      'NOT_PUBLISHED',
    );
  });

  it('distinguishes a wrong duration source from a changed duration bound', () => {
    const def = definition(Kind.DURATION).withMinValue('PT1H').build();
    const elapsed = CedarBuilders.durationFieldBuilder().withSchemaName('Duration').withSchemaDescription('Elapsed time').build();
    fails(
      () => Resolver.projectToField(elapsed, definition(Kind.STRING).build(), '/elapsed'),
      '/elapsed/_valueConstraintRef',
      /Expected duration definition/,
      'INCOMPATIBLE_DATATYPE',
    );
    const bound = Resolver.rebindField(elapsed, def);
    const drift = ModelCopies.withChanges(bound, {
      valueConstraints: ModelCopies.withChanges(bound.valueConstraints, { minValue: 'PT2H' } as never),
    } as never);
    fails(
      () => Resolver.verifyFieldProjection(drift, Resolver.registryFrom([def]), '/elapsed'),
      '/elapsed/_valueConstraints/minValue',
      /Mismatched duration rule minValue/,
    );
  });

  it('locates changed field rules and escaped binding occurrences', () => {
    const def = definition(Kind.STRING).withMinLength(3).build();
    const builder = () => CedarBuilders.textFieldBuilder().withSchemaName('Identifier').withSchemaDescription('Identifier');
    const bound = builder().withBoundValueConstraint(def).build();
    const local = builder().withMinLength(2).build();
    const drift = ModelCopies.withChanges(bound, { valueConstraints: local.valueConstraints } as never);
    fails(
      () => Resolver.verifyFieldProjection(drift, Resolver.registryFrom([def]), '/field'),
      '/field/_valueConstraints/minLength',
      /Projected minLength .*2.*3/,
    );
    const group = (child: typeof bound) =>
      CedarBuilders.templateElementBuilder()
        .withSchemaName('Sample')
        .withSchemaDescription('Sample')
        .addChild(child, child.createDeploymentBuilder('Path~/key').build())
        .build();
    expect(() => Resolver.assertBindingsPreserved(group(bound), group(local))).toThrow(
      expect.objectContaining({ path: '/properties/Path~0~1key/_valueConstraintRef' }),
    );
  });

  it('reports the unit when only the stored numeric unit has drifted', () => {
    const def = definition(Kind.DECIMAL).withUnit('mg').build();
    const bound = CedarBuilders.numericFieldBuilder()
      .withSchemaName('Mass')
      .withSchemaDescription('Mass')
      .withBoundValueConstraint(def)
      .build();
    const drift = ModelCopies.withChanges(bound, {
      valueConstraints: ModelCopies.withChanges(bound.valueConstraints, { unitOfMeasure: 'kg' } as never),
    } as never);
    fails(
      () => Resolver.verifyFieldProjection(drift, Resolver.registryFrom([def]), '/mass'),
      '/mass/_valueConstraints/unitOfMeasure',
      /Projected unitOfMeasure .*kg.*mg/,
    );
  });

  it('distinguishes a numeric range refusal from a decimal precision refusal', () => {
    const def = definition(Kind.DECIMAL).withMinValue(1).withMaxValue(10).withDecimalPlaces(1).build();
    for (const [value, message] of [
      [0, /below minValue 1/],
      [11, /above maxValue 10/],
      [1.23, /decimal|precision/i],
    ] as const) {
      const field = CedarBuilders.numericFieldBuilder()
        .withSchemaName('Weight')
        .withSchemaDescription('Weight')
        .withDefaultValue(value)
        .withValueConstraintRef(def.toReference())
        .build();
      fails(
        () => Resolver.resolveField(field, Resolver.registryFrom([def])),
        '/_valueConstraints/defaultValue',
        message,
        'INVALID_DEFAULT',
      );
    }
  });

  it('requires the correct source for precision on an unresolved temporal field', () => {
    const shared = definition(Kind.DATE).withGranularity('day').build();
    const local = definition(Kind.DATE).build();
    const builder = () =>
      CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Date')
        .withSchemaDescription('Collection')
        .withValueConstraintRef(local.toReference());
    for (const [field, def] of [
      [builder().withTemporalGranularity(TemporalGranularity.DAY).build(), shared],
      [builder().build(), local],
    ] as const) {
      fails(
        () => Resolver.resolveField(field, Resolver.registryFrom([def])),
        '/_valueConstraintRef',
        /Temporal rules must come from the pinned profile/,
        'INCOMPATIBLE_DATATYPE',
      );
    }
  });

  it.each([false, true])('rejects an explicit timezone flag of %s before a date rule can discard it', (flag) => {
    const builder = CedarBuilders.temporalFieldBuilder()
      .withSchemaName('Visit')
      .withSchemaDescription('Visit date')
      .withConstraintRules()
      .withTemporalType(TemporalType.DATE)
      .withTemporalGranularity(TemporalGranularity.DAY);
    expect(() => builder.build()).not.toThrow();
    expect(() => builder.withTimezoneEnabled(flag).build()).toThrow(/timezoneEnabled.*absent for dates/);
  });

  it('rejects incompatible precision on a new temporal binding without changing the unbound field', () => {
    const clock = definition(Kind.TIME).build();
    const builder = () =>
      CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Visit')
        .withSchemaDescription('Visit date')
        .withTemporalGranularity(TemporalGranularity.DAY);
    const date = builder().withTemporalType(TemporalType.DATE).build();
    fails(() => Resolver.projectToField(date, clock, '/visit'), '/visit/granularity', /incompatible/, 'INCOMPATIBLE_DATATYPE');
    fails(() => Resolver.rebindField(date, clock), '/granularity', /incompatible/, 'INCOMPATIBLE_DATATYPE');
    expect(() => builder().withBoundValueConstraint(clock).build()).toThrow(/incompatible/);
    expect(date.valueConstraintRef).toBeNull();
    expect(date.temporalGranularity).toBe(TemporalGranularity.DAY);
    const timestamp = definition(Kind.DATETIME).build();
    expect(Resolver.rebindField(date, timestamp).temporalGranularity).toBe(TemporalGranularity.DAY);
    const shared = definition(Kind.TIME).withGranularity('minute').withTimezoneEnabled(true).build();
    expect(Resolver.rebindField(date, shared).temporalGranularity).toBe(TemporalGranularity.MINUTE);
  });

  it('preserves the presentation of a stored datatype-only reference when reading the same revision', () => {
    const clock = definition(Kind.TIME).build();
    const stored = CedarBuilders.temporalFieldBuilder()
      .withSchemaName('Legacy')
      .withSchemaDescription('Legacy')
      .withTemporalGranularity(TemporalGranularity.DAY)
      .withValueConstraintRef(clock.toReference())
      .build();
    const resolved = Resolver.resolveField(stored, Resolver.registryFrom([clock]));
    expect(resolved.temporalGranularity).toBe(TemporalGranularity.DAY);
    expect(Resolver.rebindField(resolved, clock)).toBe(resolved);
  });

  it('checks inherited precision only on a revision change that would reuse it', () => {
    const day = definition(Kind.DATE).build();
    const field = CedarBuilders.temporalFieldBuilder()
      .withSchemaName('Date')
      .withSchemaDescription('Collection')
      .withTemporalGranularity(TemporalGranularity.DAY)
      .withValueConstraintRef(day.toReference())
      .build();
    const bound = Resolver.resolveField(field, Resolver.registryFrom([day]));
    const time = definition(Kind.TIME, '2.0.0').build();
    fails(() => Resolver.rebindField(bound, time), '/granularity', /existing granularity is incompatible/, 'INCOMPATIBLE_DATATYPE');
    const pinned = definition(Kind.TIME, '2.0.0').withGranularity('minute').withTimezoneEnabled(true).build();
    const result = Resolver.rebindField(bound, pinned);
    expect(result.temporalGranularity).toBe(TemporalGranularity.MINUTE);
    expect(result.timezoneEnabled).toBe(true);
    const registry = Resolver.registryFrom([pinned]);
    for (const [key, value, reason] of [
      ['timezoneEnabled', false, /Mismatched temporal rule timezoneEnabled/],
      ['temporalGranularity', TemporalGranularity.SECOND, /Mismatched temporal rule temporalGranularity/],
      ['temporalType', TemporalType.DATE, /Projected temporalType .*date.*time/],
    ] as const) {
      const drift = ModelCopies.withChanges(result, {
        valueConstraints: ModelCopies.withChanges(result.valueConstraints, { [key]: value } as never),
      } as never);
      fails(() => Resolver.verifyFieldProjection(drift, registry, '/sample'), '/sample/_valueConstraints/' + key, reason);
    }
    fails(
      () => Resolver.rebindField(bound, definition(Kind.STRING, '2.0.0').build()),
      '/_valueConstraintRef',
      /Temporal field cannot bind a xsd:string/,
      'INCOMPATIBLE_DATATYPE',
    );
  });
});
