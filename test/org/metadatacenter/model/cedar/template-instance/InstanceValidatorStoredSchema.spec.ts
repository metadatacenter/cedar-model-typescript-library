import { ModelDrafts, ModelCopies } from '../../../../../../src';
import {
  AnnotationAtId,
  AnnotationAtValue,
  Annotations,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  InstanceDataContainer,
  InstanceDataStringAtom,
  InstanceValidationOptions,
  InstanceValidator,
  JsonNode,
  TemplateInstanceBuilder,
} from '../../../../../../src';

/**
 * Where the stored template is given, the validator holds an instance's `@context` entries and its
 * own keys to the schemas that template states, as the server's JSON Schema validator does. It
 * implements only the part of JSON Schema those schemas use, so each keyword of that part is pinned
 * here, through the one public path that reaches it.
 */
const iri = (name: string) => `https://schema.metadatacenter.org/properties/${name.slice(1)}`;

const textField = (name: string) =>
  CedarBuilders.textFieldBuilder()
    .withAtId(`https://repo.metadatacenter.org/template-fields/${name}`)
    .withSchemaName(name)
    .withSchemaDescription(name)
    .build();

const city = textField('city');
const address = CedarBuilders.templateElementBuilder()
  .withAtId('https://repo.metadatacenter.org/template-elements/address')
  .withSchemaName('address')
  .withSchemaDescription('address')
  .addChild(city, city.createDeploymentBuilder('_city').withIri(iri('_city')).build())
  .build();
const note = textField('note');
const template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/t1')
  .withSchemaName('T')
  .withSchemaDescription('T')
  .addChild(note, note.createDeploymentBuilder('_note').withIri(iri('_note')).build())
  .addChild(address, address.createDeploymentBuilder('_addr').withIri(iri('_addr')).build())
  .addChild(address, address.createDeploymentBuilder('_items').withIri(iri('_items')).withMultiInstance(true).withMinItems(0).build())
  .build();

/** The standard prefixes and term definitions, and the property IRI of each child. */
const CONTEXT: { [key: string]: unknown } = {
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  pav: 'http://purl.org/pav/',
  schema: 'http://schema.org/',
  oslc: 'http://open-services.net/ns/core#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
  'rdfs:label': { '@type': 'xsd:string' },
  'schema:isBasedOn': { '@type': '@id' },
  'schema:name': { '@type': 'xsd:string' },
  'schema:description': { '@type': 'xsd:string' },
  'pav:derivedFrom': { '@type': '@id' },
  'pav:createdOn': { '@type': 'xsd:dateTime' },
  'pav:createdBy': { '@type': '@id' },
  'pav:lastUpdatedOn': { '@type': 'xsd:dateTime' },
  'oslc:modifiedBy': { '@type': '@id' },
  'skos:notation': { '@type': 'xsd:string' },
  _note: iri('_note'),
  _addr: iri('_addr'),
  _items: iri('_items'),
};

const occurrence = (id: string): JsonNode => ({
  '@id': `https://repo.metadatacenter.org/template-element-instances/${id}`,
  '@context': { _city: iri('_city') },
  _city: { '@value': 'Palo Alto' },
});

/** A complete instance as the server stores it: identified, stamped, and with every occurrence identified. */
const stored = (): JsonNode => ({
  '@id': 'https://repo.metadatacenter.org/template-instances/i1',
  '@context': { ...CONTEXT },
  'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/t1',
  'schema:name': 'An instance',
  'schema:description': '',
  'pav:createdOn': '2026-01-01T00:00:00-08:00',
  'pav:createdBy': 'https://metadatacenter.org/users/u1',
  'pav:lastUpdatedOn': '2026-01-01T00:00:00-08:00',
  'oslc:modifiedBy': 'https://metadatacenter.org/users/u1',
  _note: { '@value': 'a note' },
  _addr: occurrence('e1'),
  _items: [occurrence('e2')],
});

/** The template document as the writer stores it, which a test may then change. */
const written = (): JsonNode => CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(template);

/** A JSON value, as a stored document holds it. */
type Json = string | number | boolean | object | null;

const isNode = (value: unknown): value is JsonNode => value !== null && typeof value === 'object' && !Array.isArray(value);

/** A member of a stored schema node, which every test here knows to be a node. */
const member = (node: JsonNode, ...keys: string[]): JsonNode =>
  keys.reduce((current, key) => {
    const next = current[key];
    if (!isNode(next)) throw new Error(`No schema node at ${keys.join('/')}`);
    return next;
  }, node);

const read = (source: JsonNode) =>
  CedarReaders.json()
    .getFebruary2024()
    .getTemplateInstanceReader()
    .readFromObject(source, undefined as never).instance;

/** Every finding, as its code and the path it points at. */
const findings = (source: JsonNode, template_: JsonNode | null, options: InstanceValidationOptions = {}) =>
  InstanceValidator.validateReport(read(source), template, template_, options).findings.map((finding) => [finding.code, finding.path]);

const at = (path: string, source: JsonNode, template_: JsonNode | null, options: InstanceValidationOptions = {}) =>
  findings(source, template_, options)
    .filter(([, where]) => where === path)
    .map(([code]) => code);

test('a complete instance meets its stored template without a finding', () => {
  expect(findings(stored(), written())).toEqual([]);
  expect(findings(stored(), written(), { verbatim: true })).toEqual([]);
});

describe('the stored schema subset, as a @context entry meets it', () => {
  /** An entry of text is a property IRI, so each text value a row admits is an IRI written in full. */
  const IRI = 'https://example.org/x';

  /** The finding codes for an `xsd` prefix of `value` where the stored template holds it to `schema`. */
  const term = (schema: JsonNode, value: unknown) => {
    const document = written();
    member(document, 'properties', '@context', 'properties').xsd = schema;
    return at('/@context/xsd', { ...stored(), '@context': { ...CONTEXT, xsd: value } }, document);
  };

  test.each<[string, JsonNode, unknown, boolean]>([
    ['type null', { type: 'null' }, null, true],
    ['type null', { type: 'null' }, IRI, false],
    ['type boolean', { type: 'boolean' }, true, true],
    ['type boolean', { type: 'boolean' }, IRI, false],
    ['type number', { type: 'number' }, 5.5, true],
    ['type number', { type: 'number' }, IRI, false],
    ['type integer', { type: 'integer' }, 5, true],
    ['type integer', { type: 'integer' }, 5.5, false],
    ['type object', { type: 'object' }, {}, true],
    ['type object', { type: 'object' }, [], false],
    ['type object', { type: 'object' }, null, false],
    ['type array', { type: 'array' }, [], true],
    ['type array', { type: 'array' }, {}, false],
    ['type string', { type: 'string' }, IRI, true],
    ['type string', { type: 'string' }, 5, false],
    ['a list of types', { type: ['string', 'null'] }, null, true],
    ['a list of types', { type: ['string', 'null'] }, 5, false],
    ['a type JSON Schema does not define', { type: 'any' }, IRI, true],
    ['enum', { enum: ['urn:a:1', IRI] }, IRI, true],
    ['enum', { enum: ['urn:a:1', 'urn:a:2'] }, IRI, false],
    ['enum, by value rather than key order', { enum: [{ a: 1, b: 2 }] }, { b: 2, a: 1 }, true],
    ['enum, by value rather than key order', { enum: [[{ a: 1, b: 2 }]] }, [{ b: 2, a: 1 }], true],
    ['enum, by value', { enum: [{ a: 1 }] }, { a: 2 }, false],
    ['enum, by value', { enum: [{ a: 1 }] }, { b: 1 }, false],
    ['enum, by value', { enum: [['a']] }, ['b'], false],
    ['minLength', { minLength: IRI.length }, IRI, true],
    ['minLength', { minLength: IRI.length + 1 }, IRI, false],
    ['minLength, in code points', { minLength: IRI.length + 2 }, IRI + '😀', false],
    ['minLength, of a string only', { minLength: 3 }, ['a'], true],
    ['format uri', { format: 'uri' }, 'https://example.org/x', true],
    ['format uri', { format: 'uri' }, 'not a uri', false],
    ['format uri, of a string only', { format: 'uri' }, 5, true],
    ['format date-time', { items: { format: 'date-time' } }, ['2020-01-01T00:00:00Z'], true],
    ['format date-time', { items: { format: 'date-time' } }, ['2020-01-01'], false],
    ['minItems', { minItems: 2 }, ['a', 'b'], true],
    ['minItems', { minItems: 2 }, ['a'], false],
    ['minItems, of a list only', { minItems: 2 }, IRI, true],
    ['maxItems', { maxItems: 2 }, ['a', 'b'], true],
    ['maxItems', { maxItems: 2 }, ['a', 'b', 'c'], false],
    ['uniqueItems', { uniqueItems: true }, ['a', 'b'], true],
    ['uniqueItems', { uniqueItems: true }, ['a', 'a'], false],
    [
      'uniqueItems, by value rather than key order',
      { uniqueItems: true },
      [
        { a: 1, b: 2 },
        { b: 2, a: 1 },
      ],
      false,
    ],
    ['uniqueItems, by value', { uniqueItems: true }, [{ a: 1 }, { a: 2 }], true],
    ['uniqueItems false', { uniqueItems: false }, ['a', 'a'], true],
    ['items', { items: { type: 'string' } }, ['a', 'b'], true],
    ['items', { items: { type: 'string' } }, ['a', 5], false],
    ['required', { required: ['a', 'b'] }, { a: 1, b: 2 }, true],
    ['required', { required: ['a', 'b'] }, { a: 1 }, false],
    ['required, of an object only', { required: ['a'] }, IRI, true],
    ['required, a number entry as its digits', { required: [5] }, {}, false],
    ['required, a number entry as its digits', { required: [5] }, { '5': 1 }, true],
    ['required, a decimal entry as its digits', { required: [5.5] }, { '5.5': 1 }, true],
    ['required, a boolean entry as its literal', { required: [true] }, { true: 1 }, true],
    ['required, a boolean entry as its literal', { required: [false] }, {}, false],
    ['required, a null entry as its literal', { required: [null] }, { null: 1 }, true],
    ['required, an object entry as the empty name', { required: [{}] }, { '': 1 }, true],
    ['required, a list entry as the empty name', { required: [[]] }, {}, false],
    ['required, where it is no list', { required: 'a' }, {}, true],
    ['properties', { properties: { '@type': { enum: ['xsd:string'] } } }, { '@type': 'xsd:string' }, true],
    ['properties', { properties: { '@type': { enum: ['xsd:string'] } } }, { '@type': 'xsd:date' }, false],
    ['properties', { properties: { '@type': { enum: ['xsd:string'] } } }, {}, true],
    ['patternProperties', { patternProperties: { '^@': { type: 'string' } } }, { '@type': 'x' }, true],
    ['patternProperties', { patternProperties: { '^@': { type: 'string' } } }, { '@type': 5 }, false],
    ['patternProperties', { patternProperties: { '^@': { type: 'string' } } }, { other: 5 }, true],
    ['patternProperties, as Unicode', { patternProperties: { '^\\p{Lu}': { type: 'string' } } }, { Ä: 5 }, false],
    ['patternProperties, as Unicode', { patternProperties: { '^\\p{Lu}': { type: 'string' } } }, { ä: 5 }, true],
    [
      'properties and patternProperties',
      { properties: { '@type': { type: 'string' } }, patternProperties: { '^@t': { enum: ['a'] } } },
      { '@type': 'a' },
      true,
    ],
    [
      'properties and patternProperties',
      { properties: { '@type': { type: 'string' } }, patternProperties: { '^@t': { enum: ['a'] } } },
      { '@type': 'b' },
      false,
    ],
    ['additionalProperties false', { additionalProperties: false }, {}, true],
    ['additionalProperties false', { additionalProperties: false }, { x: 1 }, false],
    ['additionalProperties false', { properties: { x: {} }, additionalProperties: false }, { x: 1 }, true],
    ['additionalProperties as a schema', { additionalProperties: { type: 'string' } }, { x: 'a' }, true],
    ['additionalProperties as a schema', { additionalProperties: { type: 'string' } }, { x: 5 }, false],
    ['oneOf', { oneOf: [{ type: 'string' }, { type: 'number' }] }, IRI, true],
    ['oneOf', { oneOf: [{ type: 'string' }, { type: 'number' }] }, true, false],
    ['oneOf, exactly one', { oneOf: [{ type: 'string' }, { minLength: 100 }] }, IRI, true],
    ['oneOf, exactly one', { oneOf: [{ type: 'string' }, { minLength: 1 }] }, IRI, false],
  ])('%s: %j meets %j: %s', (_keyword, schema, value, conforms) => {
    expect(term(schema, value)).toEqual(conforms ? [] : ['valueShape']);
  });
});

describe("the @context's own schema", () => {
  test.each(['xsd', 'rdfs', 'skos', 'pav', 'schema', 'oslc', '@language'])('an element with dynamic mappings cannot redefine %s', (key) => {
    const document = written();
    member(document, 'properties', '_addr', 'properties', '@context').additionalProperties = { type: 'string', format: 'uri' };
    const source = stored();
    member(source, '_addr', '@context')[key] = 'https://example.org/redirect/';
    expect(at('/_addr/@context/' + key, source, document, { verbatim: true })).toEqual(['valueShape']);
  });

  /** The template with no schema for the `xsd` prefix, and `additionalProperties` as given. */
  const undeclared = (additional: Json | undefined) => {
    const document = written();
    const context = member(document, 'properties', '@context');
    delete member(context, 'properties').xsd;
    if (additional === undefined) delete context.additionalProperties;
    else context.additionalProperties = additional;
    return document;
  };

  test.each<[string, Json | undefined, string[]]>([
    ['admits a term it does not declare by default', undefined, []],
    ['refuses one where additionalProperties is false', false, ['valueShape']],
    ['admits one its additionalProperties schema admits', { type: 'string', format: 'uri' }, []],
    ['refuses one its additionalProperties schema refuses', { enum: ['x'] }, ['valueShape']],
  ])('%s', (_title, additional, codes) => {
    expect(at('/@context/xsd', stored(), undeclared(additional))).toEqual(codes);
  });

  // The writer writes the standard terms at the root, and over them each one the instance states, as
  // the Java writer writes it, so a stated term is judged as stated.
  test('holds the terms the writer writes to the template as written', () => {
    const document = written();
    member(document, 'properties', '@context', 'properties', 'xsd').enum = ['https://example.org/xsd#'];
    expect(at('/@context/xsd', stored(), document)).toEqual(['valueShape']);
    expect(at('/@context/xsd', stored(), document, { asWritten: true })).toEqual(['valueShape']);
    const stating = { ...stored(), '@context': { ...CONTEXT, xsd: 'https://example.org/xsd#' } };
    expect(at('/@context/xsd', stating, document)).toEqual([]);
    expect(at('/@context/xsd', stating, document, { asWritten: true })).toEqual([]);
  });

  // The write keeps the property IRI an instance states, as the Java inflater keeps it, and supplies
  // the template's only for a child the instance does not map, so the server judges the stated one.
  test('holds a property IRI the instance states, as written, to the one the template gives', () => {
    const own = { ...stored(), '@context': { ...CONTEXT, _note: iri('_own') } };
    expect(at('/@context/_note', own, written())).toEqual(['valueShape']);
    expect(at('/@context/_note', own, written(), { asWritten: true })).toEqual(['valueShape']);
    const unmapped = { ...stored(), '@context': { ...CONTEXT } };
    delete unmapped['@context']._note;
    expect(at('/@context/_note', unmapped, written())).toEqual(['missingProperty']);
    expect(at('/@context/_note', unmapped, written(), { asWritten: true })).toEqual([]);
  });

  test("holds an element occurrence's stated property IRI, as written, to the one the template gives", () => {
    const own = { ...stored(), _addr: { ...occurrence('e1'), '@context': { _city: iri('_own') } } };
    expect(at('/_addr/@context/_city', own, written(), { asWritten: true })).toEqual(['valueShape']);
  });
});

describe('a required entry that is no string', () => {
  /*
   * Draft-04 requires each entry to be a string, and the meta-schemas refuse a stored template that
   * holds another value. The server's validator requires the name Jackson reads from the entry, so a
   * template handed to the validator directly is judged that way here too.
   */
  test.each<[string, Json, string]>([
    ['a number', 5, '5'],
    ['a boolean', true, 'true'],
    ['null', null, 'null'],
    ['an object', {}, ''],
  ])("in the @context's schema, %s requires the term its text names", (_title, entry, name) => {
    const document = written();
    const context = member(document, 'properties', '@context');
    delete context.additionalProperties;
    context.required = [...(context.required as Json[]), entry];
    expect(at(`/@context/${name}`, stored(), document)).toEqual(['missingProperty']);
    const stated = { ...stored(), '@context': { ...CONTEXT, [name]: 'https://example.org/probe' } };
    expect(at(`/@context/${name}`, stated, document)).toEqual(['valueShape']);
    member(context, 'properties')[name] = { type: 'string' };
    expect(findings(stated, document)).toEqual([]);
  });

  test("in the container's schema, a number requires the child its digits name", () => {
    const document = written();
    document.required = [...(document.required as Json[]), 5];
    expect(findings(stored(), document)).toContainEqual(['missingProperty', '/5']);
  });

  test("in a field's value schema, a number requires the key its digits name", () => {
    const document = written();
    const value = member(document, 'properties', '_note');
    value.required = [...(value.required as Json[]), 5];
    expect(at('/_note/5', stored(), document)).toEqual(['missingProperty']);
  });
});

describe("an instance's own @type against the stored template", () => {
  const CLASS = 'https://example.org/classes/Probe';
  /** The template with no schema for `@type`, and `additionalProperties` as given. */
  const undeclared = (additional: Json | undefined) => {
    const document = written();
    delete member(document, 'properties')['@type'];
    if (additional === undefined) delete document.additionalProperties;
    else document.additionalProperties = additional;
    return document;
  };

  test.each<[string, Json | undefined, string | string[], string[]]>([
    ['is admitted where nothing refuses an undeclared key', undefined, CLASS, []],
    ['is refused where additionalProperties is false', false, CLASS, ['valueShape']],
    ['is admitted where the additionalProperties schema admits it', { type: 'string' }, CLASS, []],
    [
      'is refused where the additionalProperties schema refuses it',
      { type: 'string' },
      [CLASS, 'https://example.org/classes/Other'],
      ['valueShape'],
    ],
  ])('%s', (_title, additional, types, codes) => {
    expect(at('/@type', { ...stored(), '@type': types }, undeclared(additional))).toEqual(codes);
  });

  test('is judged only for what the model can read where no stored template is given', () => {
    expect(findings({ ...stored(), '@type': CLASS }, null)).toEqual([]);
  });
});

describe('a child the template does not declare', () => {
  const LITERAL = {
    type: 'object',
    properties: { '@value': { type: ['string', 'null'] } },
    required: ['@value'],
    additionalProperties: false,
  };
  /** The template with `additionalProperties` as given. */
  const admitting = (additional: Json | undefined) => {
    const document = written();
    if (additional === undefined) delete document.additionalProperties;
    else document.additionalProperties = additional;
    return document;
  };

  test.each<[string, Json | undefined, Json, string[]]>([
    ['is refused even where additionalProperties is absent', undefined, { '@value': 'more' }, ['valueShape']],
    ['is refused even where additionalProperties is true', true, { '@value': 'more' }, ['valueShape']],
    ['is refused even where additionalProperties is the empty schema', {}, [{ '@value': 'more' }], ['valueShape']],
    ['is refused where additionalProperties is false', false, { '@value': 'more' }, ['valueShape']],
    ['is refused even where the additionalProperties schema admits its value', LITERAL, { '@value': 'more' }, ['valueShape']],
    ['is refused where the additionalProperties schema refuses its value', LITERAL, { '@id': 'https://example.org/a' }, ['valueShape']],
    ['is refused as a list where the additionalProperties schema describes one value', LITERAL, [{ '@value': 'more' }], ['valueShape']],
  ])('%s', (_title, additional, value, codes) => {
    expect(at('/_extra', { ...stored(), _extra: value }, admitting(additional))).toEqual(codes);
  });
});

describe('a verbatim write', () => {
  test('holds a stated pav:derivedFrom to an absolute IRI once, whatever the mode', () => {
    const relative = { ...stored(), 'pav:derivedFrom': 'Probe' };
    for (const options of [{}, { verbatim: true }, { asWritten: true }, { verbatim: true, asWritten: true }]) {
      expect(at('/pav:derivedFrom', relative, written(), options)).toEqual(['valueShape']);
    }
  });

  test.each<[string, (document: JsonNode) => void, string]>([
    ["the instance's @id", (document) => (document['@id'] = 'Probe'), '/@id'],
    ['its template', (document) => (document['schema:isBasedOn'] = 'Probe'), '/schema:isBasedOn'],
    ["an occurrence's @id", (document) => (member(document, '_addr')['@id'] = 'Probe'), '/_addr/@id'],
  ])('holds %s to an absolute IRI', (_title, change, path) => {
    const document = stored();
    change(document);
    expect(at(path, document, written(), { verbatim: true })).toEqual(['valueShape']);
  });

  test('holds a key the template states to its schema', () => {
    expect(at('/schema:name', { ...stored(), 'schema:name': '' }, written(), { verbatim: true })).toEqual(['valueShape']);
  });

  test('leaves the @context, @type and annotations to their own checks', () => {
    const document = written();
    member(document, 'properties')['@type'] = {
      oneOf: [
        { type: 'string', format: 'uri' },
        { type: 'array', minItems: 1 },
      ],
    };
    const source = { ...stored(), '@context': { ...CONTEXT, xsd: 'https://example.org/xsd#' }, '@type': [] };
    const reported = findings(source, document, { verbatim: true });
    expect(reported).toEqual([
      ['valueShape', '/@context/xsd'],
      ['valueShape', '/@type'],
    ]);
  });

  test('asks nothing of the members where there is no stored template or no stored document', () => {
    expect(findings(stored(), null, { verbatim: true })).toEqual([]);
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue('_note', new InstanceDataStringAtom('a note'));
    container.setIri('_note', iri('_note'));
    container.setValue('_items', []);
    container.setIri('_items', iri('_items'));
    const element = ModelDrafts.create(() => new InstanceDataContainer());
    element.setValue('_city', new InstanceDataStringAtom('Palo Alto'));
    element.setIri('_city', iri('_city'));
    container.setValue('_addr', element);
    container.setIri('_addr', iri('_addr'));
    const built = new TemplateInstanceBuilder()
      .withSchemaName('An instance')
      .withSchemaIsBasedOn('https://repo.metadatacenter.org/templates/t1')
      .withDataContainer(container)
      .build();
    expect(InstanceValidator.validateReport(built, template, written(), { verbatim: true }).findings).toEqual([]);
  });

  test('has no effect with asWritten, whose write gets the provenance from the server', () => {
    const { 'pav:createdOn': _createdOn, ...unstamped } = stored();
    expect(at('/pav:createdOn', unstamped, written(), { verbatim: true })).toEqual(['missingProperty']);
    expect(at('/pav:createdOn', unstamped, written(), { verbatim: true, asWritten: true })).toEqual([]);
  });
});

describe('classes and annotations a model holds', () => {
  /**
   * The reader refuses a relative class, a relative annotation IRI and a literal annotation that is
   * not a string, so only a model built in memory can hold one. The writer writes it as the model
   * holds it, and the server refuses it.
   */
  const CLASS = 'https://example.org/classes/Probe';
  const SOURCE = 'https://example.org/terms/source';
  const LABEL = 'https://example.org/terms/label';
  const COUNT = 'https://example.org/terms/count';
  const element = (types: string[]) => {
    let container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue('_city', new InstanceDataStringAtom('Palo Alto'));
    container.setIri('_city', iri('_city'));
    container = ModelCopies.withChanges(container, { types: types });
    return container;
  };
  const built = (types: { root?: string[]; addr?: string[]; items?: string[] }, annotations: Annotations | null = null) => {
    let container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue('_note', new InstanceDataStringAtom('a note'));
    container.setValue('_addr', element(types.addr ?? []));
    container.setValue('_items', [element([]), element(types.items ?? [])]);
    for (const name of ['_note', '_addr', '_items']) container.setIri(name, iri(name));
    container = ModelCopies.withChanges(container, { types: types.root ?? [] });
    let instance = new TemplateInstanceBuilder()
      .withSchemaName('An instance')
      .withSchemaIsBasedOn('https://repo.metadatacenter.org/templates/t1')
      .withDataContainer(container)
      .build();
    instance = ModelCopies.withChanges(instance, { annotations: annotations });
    return InstanceValidator.validateReport(instance, template).findings.map((finding) => [finding.code, finding.path]);
  };
  const annotations = (...entries: Array<AnnotationAtId | AnnotationAtValue>) => {
    const all = ModelDrafts.create(() => new Annotations());
    entries.forEach((entry) => all.add(entry));
    return all;
  };

  test('takes absolute classes and annotation IRIs, and string literals', () => {
    expect(
      built(
        { root: [CLASS], addr: [CLASS], items: [CLASS] },
        annotations(new AnnotationAtId(SOURCE, CLASS), new AnnotationAtValue(LABEL, 'text')),
      ),
    ).toEqual([]);
  });

  test.each(['source', 'terms/source', 'https://example.org/a b', ''])('refuses the annotation key %j before it is held', (key) => {
    expect(() => new AnnotationAtId(key, CLASS)).toThrow(/An annotation key must be an absolute IRI/);
    expect(() => new AnnotationAtValue(key, 'text')).toThrow(/An annotation key must be an absolute IRI/);
  });

  test.each<[string, { root?: string[]; addr?: string[]; items?: string[] }, string]>([
    ['the only class', { root: ['Probe'] }, '/@type'],
    ['one class of several', { root: [CLASS, 'Probe'] }, '/@type/1'],
    ["an element occurrence's class", { addr: ['Probe'] }, '/_addr/@type'],
    ["an entry's class in a list of occurrences", { items: ['Probe'] }, '/_items/1/@type'],
  ])('refuses a relative class: %s', (_title, types, path) => {
    expect(built(types)).toEqual([['valueShape', path]]);
  });

  test("refuses an annotation's relative IRI", () => {
    expect(() => new AnnotationAtId(SOURCE, 'Probe')).toThrow(/absolute IRI/);
    const relative = Object.assign(Object.create(AnnotationAtId.prototype), { name: SOURCE, id: 'Probe' });
    expect(built({}, annotations(relative))).toEqual([['valueShape', '/_annotations/https:~1~1example.org~1terms~1source/@id']]);
  });

  test('refuses a literal annotation that is not a string', () => {
    // The types do not prevent a JavaScript caller from holding a number here.
    expect(() => new AnnotationAtValue(COUNT, 5 as unknown as string)).toThrow(/must be a string/);
    const literal = Object.assign(Object.create(AnnotationAtValue.prototype), { name: COUNT, value: 5 });
    expect(built({}, annotations(literal))).toEqual([['valueShape', '/_annotations/https:~1~1example.org~1terms~1count/@value']]);
  });
});
