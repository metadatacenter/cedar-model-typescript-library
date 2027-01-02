import { ExactDecimal, RegexChecks, RegexPolicy, ValidationFinding, ValidationPolicy } from '../../../../src/policy';
import { FieldValuePolicy, ValidationField } from '../../../../src/org/metadatacenter/policy/FieldValuePolicy';
import { TemplateValueValidator } from '../../../../src/org/metadatacenter/model/cedar/TemplateValueValidator';

const text: ValidationField = { _ui: { inputType: 'textfield' } };
const numeric: ValidationField = {
  _ui: { inputType: 'numeric' },
  _valueConstraints: { numberType: 'xsd:int' },
  required: ['@value', '@type'],
};
/** A controlled-term field: an IRI field its value constraints restrict to terms. */
const iri: ValidationField = {
  _ui: { inputType: 'textfield' },
  properties: { '@id': { type: 'string' } },
  _valueConstraints: { ontologies: [{ acronym: 'X' }] },
};
const codes = (findings: ValidationFinding[]) => findings.map((finding) => finding.code);

describe('raw field-value boundaries', () => {
  test('absent optional metadata does not invent terminology or constraints', () => {
    expect(FieldValuePolicy.isControlled({})).toBe(false);
    expect(FieldValuePolicy.isIri({})).toBe(false);
    expect(FieldValuePolicy.validateConfiguration({})).toEqual([]);
    expect(FieldValuePolicy.validate({}, 'ordinary text')).toEqual([]);
    expect(FieldValuePolicy.validateDefault({})).toEqual([]);
    expect(() => FieldValuePolicy.assertConsistent({})).not.toThrow();
    expect(FieldValuePolicy.validateNode({}, { '@value': 'ordinary text' })).toEqual([]);
  });

  test.each([17, true, {}, ['answer']])('rejects a populated non-string scalar %j', (value) => {
    const findings = FieldValuePolicy.validate(text, value, '/Answer/@value');
    expect(codes(findings)).toEqual(['valueShape']);
    expect(ValidationPolicy.summarize(findings).canSave).toBe(false);
  });

  test.each([null, undefined, '', 7, true, []])('rejects a missing or non-object field slot %j', (node) => {
    const findings = FieldValuePolicy.validateNode(text, node, '/Answer');
    expect(findings).toEqual([expect.objectContaining({ code: 'valueShape', category: 'structural', path: '/Answer' })]);
  });

  test('distinguishes missing required properties from an unanswered typed literal', () => {
    expect(codes(FieldValuePolicy.validateNode(numeric, { '@value': null }))).toEqual(['missingProperty']);
    const required = { ...numeric, _valueConstraints: { numberType: 'xsd:int', requiredValue: true } };
    const findings = FieldValuePolicy.validateNode(required, { '@value': null, '@type': 'xsd:int' }, '/Amount');
    expect(findings).toEqual([expect.objectContaining({ code: 'required', category: 'completeness', path: '/Amount/@value' })]);
    expect(ValidationPolicy.summarize(findings).canSave).toBe(true);
    expect(codes(FieldValuePolicy.validateNode(text, {}, '/Text'))).toEqual(['missingProperty']);
    expect(codes(FieldValuePolicy.validateNode(text, { 'rdfs:label': 'Label only' }))).toEqual(['valueShape']);
  });

  test.each(['radio', 'list'])('a label cannot stand in for a null %s literal', (inputType) => {
    const field = { _ui: { inputType }, _valueConstraints: { literals: [{ label: 'Personal' }] } };
    const bad = FieldValuePolicy.validateNode(field, { '@value': null, 'rdfs:label': 'Personal' }, '/Creator/0/Choice');
    expect(bad).toEqual([expect.objectContaining({ code: 'valueShape', category: 'structural', path: '/Creator/0/Choice/rdfs:label' })]);
    expect(ValidationPolicy.summarize(bad).canSave).toBe(false);
    expect(FieldValuePolicy.validateNode(field, { '@value': null })).toEqual([]);
    expect(FieldValuePolicy.validateNode(field, { '@value': 'Personal' })).toEqual([]);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 'https://example.org/term', 'rdfs:label': 'Personal' })).toEqual([]);
  });

  test('keeps a literal field distinct from an IRI field', () => {
    expect(codes(FieldValuePolicy.validateNode(text, { '@id': 'urn:term', '@value': 'text' }))).toEqual(['valueShape']);
    expect(codes(FieldValuePolicy.validateNode(iri, { '@id': 'urn:term', '@value': 'text' }))).toEqual(['valueShape']);
    expect(codes(FieldValuePolicy.validateNode(iri, { 'rdfs:label': 'Unidentified term' }))).toEqual(['controlledStructure']);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 'urn:term', '@value': null })).toEqual([]);
  });

  test.each([{}, { '@value': null }])('recognizes an unanswered IRI slot %j without claiming an invalid identifier', (node) => {
    expect(FieldValuePolicy.validateNode(iri, node)).toEqual([]);
    const required = { ...iri, _valueConstraints: { ...iri._valueConstraints, requiredValue: true } };
    const findings = FieldValuePolicy.validateNode(required, node, '/Term');
    expect(codes(findings)).toEqual(['required']);
    expect(ValidationPolicy.summarize(findings)).toMatchObject({ canSave: true, isValid: false });
  });

  test.each([{}, { '@id': 'urn:answer' }])('checks classes on a resource answer %j', (answer) => {
    const field = { ...iri, properties: { ...iri.properties, '@type': { type: 'string', format: 'uri' } } };
    for (const type of ['@id', 'relative', ['urn:class'], ['urn:class', 'relative']])
      expect(codes(FieldValuePolicy.validateNode(field, { ...answer, '@type': type }))).toContain('valueShape');
    expect(FieldValuePolicy.validateNode(field, { ...answer, '@type': 'urn:class' })).toEqual([]);
    const legacy = { ...iri, properties: { ...iri.properties, '@type': { oneOf: [{ type: 'string' }, { type: 'array' }] } } };
    expect(FieldValuePolicy.validateNode(legacy, { ...answer, '@type': ['urn:one', 'urn:two'] })).toEqual([]);
    for (const type of [[], ['urn:one', '@id'], ['urn:one', 'urn:one']])
      expect(codes(FieldValuePolicy.validateNode(legacy, { ...answer, '@type': type }))).toContain('valueShape');
  });

  test.each([{ 'rdfs:label': null }, { 'rdfs:label': '' }, { '@type': 'urn:class' }, { '@type': 'urn:class', 'rdfs:label': null }])(
    'reads an IRI slot without @id as unfilled, whatever else it holds: %j',
    (node) => {
      expect(FieldValuePolicy.validateNode(iri, node)).toEqual([]);
      const required = { ...iri, _valueConstraints: { ...iri._valueConstraints, requiredValue: true } };
      expect(codes(FieldValuePolicy.validateNode(required, node))).toEqual(['required']);
    },
  );

  test('refuses a label without an IRI only where the label claims a controlled term', () => {
    expect(codes(FieldValuePolicy.validateNode(iri, { '@type': 'urn:class', 'rdfs:label': 'Term' }))).toEqual(['controlledStructure']);
    const link: ValidationField = { _ui: { inputType: 'link' }, properties: { '@id': { type: 'string' } } };
    expect(FieldValuePolicy.validateNode(link, { 'rdfs:label': 'A page' })).toEqual([]);
  });

  test('refuses a key a closed schema does not declare, as JSON Schema does', () => {
    const closed: ValidationField = { ...iri, properties: { '@type': {}, '@id': {}, 'rdfs:label': {} }, additionalProperties: false };
    expect(FieldValuePolicy.validateNode(closed, { 'rdfs:label': null })).toEqual([]);
    expect(codes(FieldValuePolicy.validateNode(closed, { '@value': null }))).toEqual(['valueShape']);
    expect(codes(FieldValuePolicy.validateNode(closed, { '@id': 'urn:term', 'skos:notation': 'T1' }))).toEqual(['valueShape']);
    const literal: ValidationField = { ...text, properties: { '@value': {} }, additionalProperties: false };
    expect(codes(FieldValuePolicy.validateNode(literal, { '@id': null }))).toEqual(['iriMalformed']);
  });

  test.each(['page-break', 'section-break', 'richtext', 'image', 'youtube'])('judges a %s slot by its schema alone', (inputType) => {
    const field: ValidationField = { _ui: { inputType }, additionalProperties: false };
    expect(FieldValuePolicy.validateNode(field, {})).toEqual([]);
    expect(codes(FieldValuePolicy.validateNode(field, { '@value': null }))).toEqual(['valueShape']);
  });

  test.each([null, '', 7])('refuses explicitly malformed IRI identifiers %j', (id) => {
    expect(codes(FieldValuePolicy.validateNode(iri, { '@id': id }))).toEqual(['iriMalformed']);
  });

  test.each(['rdfs:label', 'skos:prefLabel', 'skos:notation', '@language'])('validates optional %s metadata when present', (key) => {
    expect(codes(FieldValuePolicy.validateNode(iri, { '@id': 'urn:term', [key]: ['not a scalar'] }))).toEqual(['valueShape']);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 'urn:term', [key]: null })).toEqual([]);
  });

  test.each(['textfield', 'numeric', 'radio', 'email'])('holds the language of a null %s answer to its declaration', (inputType) => {
    const declared: ValidationField = {
      _ui: { inputType },
      properties: { '@value': {}, '@language': { type: ['string', 'null'], minLength: 1 } },
      additionalProperties: false,
    };
    expect(FieldValuePolicy.validateNode(declared, { '@value': null, '@language': '' })).toEqual([
      expect.objectContaining({ code: 'valueShape', path: '/@language' }),
    ]);
    // The declaration asks only for nonempty text or null, and no other rule judges the language of a null answer.
    for (const language of [null, 'en', 'english language', ' '])
      expect(FieldValuePolicy.validateNode(declared, { '@value': null, '@language': language })).toEqual([]);
    // An open schema that does not declare the key says nothing about it.
    expect(FieldValuePolicy.validateNode({ _ui: { inputType } }, { '@value': null, '@language': '' })).toEqual([]);
  });

  test('recognizes full datatype IRIs without accepting an unrelated populated datatype', () => {
    expect(FieldValuePolicy.validateNode(numeric, { '@type': 'http://www.w3.org/2001/XMLSchema#int', '@value': '12' })).toEqual([]);
    expect(codes(FieldValuePolicy.validateNode(numeric, { '@type': ['xsd:int'], '@value': '12' }))).toEqual(['valueShape', 'valueType']);
  });
});

describe('configuration and defaults', () => {
  test('reports malformed and inconsistent configuration at the offending property', () => {
    const findings = FieldValuePolicy.validateConfiguration({ _valueConstraints: { minLength: 5, maxLength: 2, regex: null } }, '/Field');
    expect(findings).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/Field/_valueConstraints/maxLength' }),
      expect.objectContaining({ code: 'templateConstraint', path: '/Field/_valueConstraints/regex' }),
    ]);
    expect(codes(FieldValuePolicy.validateConfiguration({ _valueConstraints: { regex: '' } }))).toEqual(['templateConstraint']);
    expect(codes(FieldValuePolicy.validateConfiguration({ _valueConstraints: { maxLength: 2147483648 } }))).toEqual(['templateConstraint']);
  });

  test('unknown numeric datatypes fail even if their bounds would otherwise be ordinary', () => {
    const field = { _ui: { inputType: 'numeric' }, _valueConstraints: { numberType: 'xsd:not-a-number', minValue: 0, maxValue: 1 } };
    expect(codes(FieldValuePolicy.validateConfiguration(field))).toEqual(['templateConstraint']);
    expect(codes(FieldValuePolicy.validate(field, '1'))).toEqual(['numberType']);
    expect(() => FieldValuePolicy.assertConsistent(field)).toThrow();
  });

  test('uses exact decimal bounds instead of rounding neighboring large integers together', () => {
    const field = {
      _ui: { inputType: 'numeric' },
      _valueConstraints: {
        numberType: 'xsd:long',
        minValue: ExactDecimal.forValue('9007199254740992'),
        maxValue: ExactDecimal.forValue('9007199254740993'),
      },
    };
    expect(FieldValuePolicy.validateConfiguration(field)).toEqual([]);
    expect(FieldValuePolicy.validate(field, '9007199254740993')).toEqual([]);
    expect(codes(FieldValuePolicy.validate(field, '9007199254740994'))).toEqual(['maxValue']);
  });

  test('allows null builder optionals while rejecting an explicitly malformed raw definition', () => {
    const field = { ...text, _valueConstraints: { minLength: null, defaultValue: null } };
    expect(codes(FieldValuePolicy.validateConfiguration(field))).toEqual(['templateConstraint']);
    expect(() => FieldValuePolicy.assertConsistent(field)).not.toThrow();
    expect(() => FieldValuePolicy.assertConsistent({ ...text, _valueConstraints: { maxLength: 2, defaultValue: 'long' } })).toThrow();
  });

  test.each([
    '',
    'urn:term',
    { termUri: null, 'rdfs:label': 'Label' },
    { termUri: '', 'rdfs:label': 'Label' },
    { termUri: 'urn:term' },
    { termUri: 'urn:term', 'rdfs:label': '' },
  ])('requires both identifier and label in a controlled default %j', (defaultValue) => {
    expect(codes(FieldValuePolicy.validateDefault({ ...iri, _valueConstraints: { ...iri._valueConstraints, defaultValue } }))).toEqual([
      'controlledStructure',
    ]);
  });

  test.each(['textarea', 'email', 'numeric', 'temporal', 'radio', 'list', 'attribute-value', 'link', 'ext-orcid'])(
    'refuses a term as the default of a %s field, whatever its constraints',
    (inputType) => {
      const defaultValue = { termUri: 'urn:term', 'rdfs:label': 'Label' };
      const properties = inputType === 'link' || inputType.startsWith('ext-') ? { '@id': {} } : { '@value': {} };
      for (const groups of [{}, { ontologies: [], branches: [], classes: [], valueSets: [] }]) {
        const field = { _ui: { inputType }, properties, _valueConstraints: { ...groups, defaultValue } };
        const findings = FieldValuePolicy.validateDefault(field);
        expect(codes(findings)).toEqual(['valueShape']);
        expect(findings[0].path).toBe('/_valueConstraints/defaultValue');
      }
    },
  );

  test('takes a term as the default of a controlled-term field that has no constraint yet', () => {
    const awaiting = { _ui: { inputType: 'textfield' }, properties: { '@id': { type: 'string' } } };
    const withDefault = (defaultValue: unknown) =>
      FieldValuePolicy.validateDefault({ ...awaiting, _valueConstraints: { defaultValue } } as ValidationField);
    expect(withDefault({ termUri: 'urn:term', 'rdfs:label': 'Label' })).toEqual([]);
    expect(codes(withDefault({ termUri: 'urn:term', 'rdfs:label': '' }))).toEqual(['controlledStructure']);
  });

  test('validates the identifier in a complete controlled default', () => {
    const defaultValue = { termUri: 'urn:term', 'rdfs:label': 'Label' };
    expect(FieldValuePolicy.validateDefault({ ...iri, _valueConstraints: { ...iri._valueConstraints, defaultValue } })).toEqual([]);
    const findings = FieldValuePolicy.validateDefault(
      { ...iri, _valueConstraints: { ...iri._valueConstraints, defaultValue: { ...defaultValue, termUri: 'relative/path' } } },
      '/Field',
    );
    expect(findings).toEqual([expect.objectContaining({ code: 'iriMalformed', path: '/Field/_valueConstraints/defaultValue/termUri' })]);
  });
});

describe('pattern verification remains distinct from value quality', () => {
  const field = { ...text, _valueConstraints: { regex: '[A-Z]+' } };

  test('an unperformed pattern check is explicitly pending', () => {
    const findings = FieldValuePolicy.validate(field, 'lowercase');
    expect(findings).toEqual([expect.objectContaining({ code: 'regexPending', verificationStatus: 'notChecked' })]);
    expect(ValidationPolicy.summarize(findings)).toMatchObject({ canSave: true, isValid: false });
  });

  test('compilation, matching and mismatching have different facts at a settled boundary', async () => {
    const findings = await RegexChecks.validate(() => ({
      syntax: FieldValuePolicy.validateConfiguration(field),
      match: FieldValuePolicy.validate(field, 'ABC'),
      mismatch: FieldValuePolicy.validate(field, 'lowercase'),
      invalid: FieldValuePolicy.validateConfiguration({ ...text, _valueConstraints: { regex: '[' } }),
      invalidValue: FieldValuePolicy.validate({ ...text, _valueConstraints: { regex: '[' } }, 'text'),
    }));
    expect(findings.syntax).toEqual([]);
    expect(findings.match).toEqual([]);
    expect(codes(findings.mismatch)).toEqual(['regex']);
    expect(findings.invalid).toEqual([expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/regex' })]);
    expect(findings.invalidValue).toEqual([]); // Syntax is reported once at the definition, not as a bad answer.
    expect(ValidationPolicy.summarize(findings.mismatch).canSave).toBe(true);
    expect(ValidationPolicy.summarize(findings.mismatch, 'template').canSave).toBe(false);
  });

  /*
   * A pattern that takes too much work is reported as Java reports one, as a verification finding whose
   * outcome is unavailable. Such a finding never blocks a save in either context, and the artifact is not
   * valid, since an applicable check did not complete.
   */
  test.each<[string, string, string]>([
    ['a pattern past the length limit', 'A'.repeat(10001), 'A'.repeat(10001)],
    ['a pattern that takes too much work', '(A+)+', 'A'.repeat(40) + '!'],
  ])('%s is reported as a check that could not finish', async (_title, regex, value) => {
    const limited = { ...text, _valueConstraints: { regex } };
    const findings = await RegexChecks.validate(() => ({
      answer: FieldValuePolicy.validate(limited, value),
      definition: FieldValuePolicy.validateConfiguration(limited),
    }));
    const unfinished = expect.objectContaining({ code: 'regexEvaluation', category: 'verification', verificationStatus: 'unavailable' });
    expect(findings.answer).toEqual([unfinished]);
    expect(findings.definition).toEqual(regex.length > 10000 ? [unfinished] : []);
    for (const context of ['instance', 'template'] as const) {
      expect(ValidationPolicy.summarize(findings.answer, context)).toMatchObject({ canSave: true, isValid: false });
      expect(ValidationPolicy.summarize(findings.definition, context)).toMatchObject({ canSave: true });
    }
  });

  test('a long answer is judged by the work its pattern takes', async () => {
    const answer = 'A'.repeat(1000001);
    expect(await RegexChecks.validate(() => FieldValuePolicy.validate({ ...text, _valueConstraints: { regex: 'A+' } }, answer))).toEqual(
      [],
    );
  });

  test("a host's policy that could not run neither validates the answer nor makes it malformed", async () => {
    const policy = new RegexPolicy();
    policy.evaluate = () => Promise.resolve('unavailable');
    const findings = await RegexChecks.validate(() => FieldValuePolicy.validate(field, 'lowercase'), policy);
    expect(findings).toEqual([
      expect.objectContaining({ code: 'regexEvaluation', category: 'verification', verificationStatus: 'unavailable' }),
    ]);
    expect(ValidationPolicy.summarize(findings)).toMatchObject({ canSave: true, isValid: false });
  });
});

describe('temporal calendar and declared precision boundaries', () => {
  test.each<[string, string | undefined, string, string[]]>([
    ['xsd:date', undefined, '2000-02-29', []],
    ['xsd:date', undefined, '1900-02-29', ['temporalCalendar']],
    ['xsd:time', undefined, '12:30', []],
    ['xsd:dateTime', 'day', '2024-02-29T00:00', []],
    ['xsd:dateTime', 'day', '2024-02-29T00:00:00', []],
    ['xsd:dateTime', 'day', '2024-02-29T01:00', ['temporalGranularity']],
    ['xsd:time', 'hour', '12:00:01', ['temporalGranularity']],
    ['xsd:time', 'hour', '12:00:00.1', ['temporalGranularity']],
    ['xsd:time', 'second', '12:30', ['temporalGranularity']],
    ['xsd:time', 'minute', '12:30:01', ['temporalGranularity']],
    ['xsd:time', 'minute', '12:30:00.1', ['temporalGranularity']],
    ['xsd:not-a-date', undefined, '2024-01-01', ['temporalType']],
  ])('%s at %s granularity: %s', (temporalType, temporalGranularity, value, expected) => {
    const field = { _ui: { inputType: 'temporal', temporalGranularity }, _valueConstraints: { temporalType } } as ValidationField;
    const findings = FieldValuePolicy.validate(field, value);
    expect(codes(findings)).toEqual(expected);
    expect(ValidationPolicy.summarize(findings).canSave).toBe(!expected.includes('temporalCalendar') && !expected.includes('temporalType'));
  });
});

describe('finding codes and where they point', () => {
  test.each(['ontologies', 'branches', 'classes'])('an IRI field constrained by %s is a controlled term', (key) => {
    const field: ValidationField = { _ui: { inputType: 'textfield' }, properties: { '@id': {} }, _valueConstraints: { [key]: [] } };
    expect(FieldValuePolicy.isControlled(field)).toBe(true);
    expect(codes(FieldValuePolicy.validateNode(field, { 'rdfs:label': 'Term' }))).toEqual(['controlledStructure']);
    expect(FieldValuePolicy.isControlled({ ...field, properties: {} })).toBe(false);
    expect(FieldValuePolicy.isControlled({ ...field, _valueConstraints: { requiredValue: true } })).toBe(false);
  });

  test.each(['ext-orcid', 'ext-ror', 'ext-pfas', 'ext-pubmed', 'ext-rrid', 'ext-nih-grant-id', 'ext-doi'])(
    'an %s field takes an absolute IRI',
    (inputType) => {
      const field: ValidationField = { _ui: { inputType } };
      expect(FieldValuePolicy.isIri(field)).toBe(true);
      expect(codes(FieldValuePolicy.validate(field, 'relative/path'))).toEqual(['iriMalformed']);
    },
  );

  test.each(['controlled-term', 'controlled'])('no input type names a controlled-term field, %s included', (inputType) => {
    const field: ValidationField = { _ui: { inputType }, _valueConstraints: { ontologies: [{ acronym: 'X' }] } };
    expect(FieldValuePolicy.isControlled(field)).toBe(false);
    expect(FieldValuePolicy.isIri(field)).toBe(false);
    expect(FieldValuePolicy.validate(field, 'not an iri')).toEqual([]);
    expect(FieldValuePolicy.isControlled({ ...field, properties: { '@id': {} } })).toBe(true);
  });

  test.each(['link', 'ext-orcid', 'ext-unlisted'])(
    'a %s field is an IRI field, and a controlled term, without declaring @id',
    (inputType) => {
      const field: ValidationField = { _ui: { inputType }, properties: { 'rdfs:label': {} }, _valueConstraints: {} };
      expect(FieldValuePolicy.isIri(field)).toBe(true);
      expect(FieldValuePolicy.isControlled(field)).toBe(false);
      const controlled: ValidationField = { ...field, _valueConstraints: { ontologies: [{ acronym: 'X' }] } };
      expect(FieldValuePolicy.isControlled(controlled)).toBe(true);
      expect(codes(FieldValuePolicy.validateNode(controlled, { 'rdfs:label': 'Term' }))).toEqual(['controlledStructure']);
      expect(codes(FieldValuePolicy.validate(controlled, 'relative/path'))).toEqual(['iriMalformed']);
    },
  );

  test('an unlisted authority type reports an unchecked default identifier, as Java does', () => {
    const field: ValidationField = { _ui: { inputType: 'ext-unlisted' }, _valueConstraints: { defaultValue: 'https://example.org/a' } };
    expect(FieldValuePolicy.isAuthorityType('ext-unlisted')).toBe(true);
    expect(FieldValuePolicy.isAuthorityType('link')).toBe(false);
    expect(FieldValuePolicy.isAuthorityType(undefined)).toBe(false);
    expect(TemplateValueValidator.validateSource(field).findings.map((f) => f.code)).toEqual(['semanticNotChecked']);
  });

  test('a field that declares @id takes an IRI whatever its input type', () => {
    expect(FieldValuePolicy.isIri({ _ui: { inputType: 'textfield' }, properties: { '@id': {} } })).toBe(true);
    expect(FieldValuePolicy.isIri({ _ui: { inputType: 'textfield' }, properties: { '@value': {} } })).toBe(false);
  });

  test.each<[string, string, string]>([
    ['xsd:byte', '-128', '127'],
    ['xsd:short', '-32768', '32767'],
    ['xsd:int', '-2147483648', '2147483647'],
  ])('%s holds exactly %s to %s', (numberType, minimum, maximum) => {
    const field: ValidationField = { _ui: { inputType: 'numeric' }, _valueConstraints: { numberType } };
    expect(FieldValuePolicy.validate(field, minimum)).toEqual([]);
    expect(FieldValuePolicy.validate(field, maximum)).toEqual([]);
    expect(codes(FieldValuePolicy.validate(field, (BigInt(minimum) - 1n).toString()))).toEqual(['numberType']);
    expect(codes(FieldValuePolicy.validate(field, (BigInt(maximum) + 1n).toString()))).toEqual(['numberType']);
  });

  test('judges a value as an instance answer unless told it is a default', () => {
    const field: ValidationField = { _ui: { inputType: 'numeric' }, _valueConstraints: { numberType: 'xsd:int' } };
    expect(FieldValuePolicy.validate(field, '1.0')).toEqual([expect.objectContaining({ code: 'numberType', path: '' })]);
  });

  test('holds a double bound to the range of xsd:double', () => {
    const field = (maxValue: ExactDecimal): ValidationField => ({
      _ui: { inputType: 'numeric' },
      _valueConstraints: { numberType: 'xsd:double', maxValue },
    });
    expect(FieldValuePolicy.validateConfiguration(field(ExactDecimal.forValue('1e308')))).toEqual([]);
    expect(FieldValuePolicy.validateConfiguration(field(ExactDecimal.forValue('1e309')))).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/maxValue' }),
    ]);
  });

  test('an empty pattern constrains nothing', () => {
    expect(FieldValuePolicy.validate({ ...text, _valueConstraints: { regex: '' } }, 'anything')).toEqual([]);
  });

  test('points a finding below the root when no path is given', () => {
    expect(FieldValuePolicy.validateNode(text, {})).toEqual([expect.objectContaining({ code: 'missingProperty', path: '/@value' })]);
    expect(FieldValuePolicy.validateDefault({ ...text, _valueConstraints: { defaultValue: 'ab', minLength: 3 } })).toEqual([
      expect.objectContaining({ code: 'minLength', path: '/_valueConstraints/defaultValue' }),
    ]);
  });

  test('points a slot finding at the property it concerns', () => {
    expect(FieldValuePolicy.validateNode(text, {}, '/Text')).toEqual([
      expect.objectContaining({ code: 'missingProperty', path: '/Text/@value' }),
    ]);
    expect(FieldValuePolicy.validateNode(text, { '@id': 'urn:term' }, '/Text')).toEqual([
      expect.objectContaining({ code: 'valueShape', path: '/Text/@id' }),
    ]);
    expect(FieldValuePolicy.validateNode(text, { 'rdfs:label': null }, '/Text')).toEqual([
      expect.objectContaining({ code: 'valueShape', path: '/Text/@value' }),
    ]);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 7 }, '/Term')).toEqual([
      expect.objectContaining({ code: 'iriMalformed', path: '/Term/@id' }),
    ]);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 'urn:term', '@value': 'text' }, '/Term')).toEqual([
      expect.objectContaining({ code: 'valueShape', path: '/Term/@value' }),
    ]);
    expect(FieldValuePolicy.validateNode(iri, { '@id': 'relative/path' }, '/Term')).toEqual([
      expect.objectContaining({ code: 'iriMalformed', path: '/Term/@id' }),
    ]);
  });

  test('reads an empty literal as unanswered', () => {
    const required: ValidationField = { ...text, _valueConstraints: { requiredValue: true, minLength: 3 } };
    expect(FieldValuePolicy.validateNode(required, { '@value': '' }, '/Text')).toEqual([
      expect.objectContaining({ code: 'required', path: '/Text/@value' }),
    ]);
  });

  test.each<[string, string, string, string[]]>([
    ['xsd:dateTime', 'year', '2024-01-01T00:00', []],
    ['xsd:dateTime', 'year', '2024-01-01T01:00', ['temporalGranularity']],
    ['xsd:dateTime', 'month', '2024-01-01T00:00', []],
    ['xsd:dateTime', 'month', '2024-01-01T00:01', ['temporalGranularity']],
    ['xsd:time', 'decimalSecond', '12:30:15.5', []],
    ['xsd:time', 'decimalSecond', '12:30.5', ['temporalGranularity']],
    ['xsd:time', 'second', '12:30.5', ['temporalGranularity']],
  ])('%s at %s granularity: %s', (temporalType, temporalGranularity, value, expected) => {
    const field: ValidationField = { _ui: { inputType: 'temporal', temporalGranularity }, _valueConstraints: { temporalType } };
    expect(codes(FieldValuePolicy.validate(field, value))).toEqual(expected);
  });
});

describe('a datatype that is not a string', () => {
  // Java reads the datatype as text, and a list reads as the empty text, which names no datatype.
  const listed: ValidationField = { _ui: { inputType: 'numeric' }, _valueConstraints: { numberType: ['xsd:int'], decimalPlace: 2 } };

  test('names no datatype in a configuration, and so takes no integer rule', () => {
    expect(FieldValuePolicy.validateConfiguration(listed)).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/numberType' }),
    ]);
    expect(FieldValuePolicy.integerWithDecimalPlaces(['xsd:int'], 2)).toBe(false);
  });

  test('names no datatype for a value', () => {
    expect(
      codes(FieldValuePolicy.validate({ _ui: { inputType: 'numeric' }, _valueConstraints: { numberType: ['xsd:int'] } }, '5')),
    ).toEqual(['numberType']);
  });
});

// Each expectation below is what Java's FieldValuePolicy answers for the same field and value, measured.
// A value judged in the template context is a default, which Java judges with its default-value flag set.
describe('boundaries the Java field rules hold', () => {
  const numericField = (constraints: Record<string, unknown>): ValidationField => ({
    _ui: { inputType: 'numeric' },
    _valueConstraints: constraints,
  });
  const time = (ui: Record<string, unknown> = {}): ValidationField => ({
    _ui: { inputType: 'temporal', temporalGranularity: 'second', ...ui },
    _valueConstraints: { temporalType: 'xsd:time' },
  });

  test('a link field takes an absolute IRI without declaring @id', () => {
    expect(codes(FieldValuePolicy.validate({ _ui: { inputType: 'link' } }, 'not an iri'))).toEqual(['iriMalformed']);
  });

  test('takes the largest integer Java holds as a length', () => {
    expect(FieldValuePolicy.validateConfiguration({ _valueConstraints: { minLength: 2147483647, maxLength: 2147483647 } })).toEqual([]);
  });

  test('compares lengths only when both are stated', () => {
    expect(FieldValuePolicy.validateConfiguration({ _valueConstraints: { minLength: 5, maxLength: null } })).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/maxLength' }),
    ]);
  });

  test.each([-1, 1.5])('holds no bound to a malformed number of decimal places, %p', (decimalPlace) => {
    expect(FieldValuePolicy.validateConfiguration(numericField({ numberType: 'xsd:decimal', decimalPlace, minValue: 0.25 }))).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/decimalPlace' }),
    ]);
  });

  // JSON holds no such number, but a caller building a field in memory can supply one.
  test.each([Number.POSITIVE_INFINITY, Number.NaN])('refuses the bound %p', (minValue) => {
    expect(FieldValuePolicy.validateConfiguration({ _valueConstraints: { minValue } })).toEqual([
      expect.objectContaining({
        code: 'templateConstraint',
        path: '/_valueConstraints/minValue',
        message: 'Numeric bounds must be finite decimal values.',
      }),
    ]);
  });

  test('judges a bound by its datatype as a default, so an exponent is no defect', () => {
    expect(FieldValuePolicy.validateConfiguration(numericField({ numberType: 'xsd:decimal', maxValue: 1e21 }))).toEqual([]);
    expect(FieldValuePolicy.validateConfiguration(numericField({ numberType: 'xsd:byte', maxValue: 200 }))).toEqual([
      expect.objectContaining({ code: 'templateConstraint', path: '/_valueConstraints/maxValue' }),
    ]);
  });

  test.each([null, undefined, ''])('takes %p as no answer', (value) => {
    expect(FieldValuePolicy.validate(text, value)).toEqual([]);
    expect(FieldValuePolicy.validate(numeric, value, '', 'template')).toEqual([]);
  });

  test('takes a number only as a numeric default', () => {
    expect(FieldValuePolicy.validate(numeric, 5, '', 'template')).toEqual([]);
    expect(codes(FieldValuePolicy.validate(numeric, 5))).toEqual(['valueShape']);
    expect(codes(FieldValuePolicy.validate(text, 5, '', 'template'))).toEqual(['valueShape']);
  });

  test('holds only a default to the range of a binary floating-point datatype', () => {
    expect(FieldValuePolicy.validate(numericField({ numberType: 'xsd:float' }), '340282346638528860000000000000000000000000')).toEqual([]);
    expect(codes(FieldValuePolicy.validate(numericField({ numberType: 'xsd:float' }), '3.5e38', '', 'template'))).toEqual(['numberType']);
    expect(FieldValuePolicy.validate(numericField({ numberType: 'xsd:decimal' }), '1e400', '', 'template')).toEqual([]);
  });

  test('counts no decimal places against a null limit', () => {
    expect(FieldValuePolicy.validate(numericField({ numberType: 'xsd:decimal', decimalPlace: null }), '1.5')).toEqual([]);
  });

  test.each([
    ['12:00:00+05:30', {}, ['timezone']],
    ['12:00:00-05:30', {}, ['timezone']],
    ['12:00:00+05:30', { timezoneEnabled: true }, []],
    ['12:00:00Zx', {}, ['temporalType']],
  ])('finds an offset only at the end of the default %s', (value, ui, expected) => {
    expect(codes(FieldValuePolicy.validate(time(ui), value, '', 'template'))).toEqual(expected);
  });
});
