import {
  CedarJsonReaders,
  CedarWriters,
  CedarYamlReaders,
  InstanceDataControlledAtom,
  InstanceDataLabelAtom,
  InstanceDataLinkAtom,
  InstanceDataNotationAtom,
  InstanceDataTypedAtom,
  JsonTemplateInstanceWriter,
} from '../../../../../src';
import { TemplateInstance } from '../../../../../src/org/metadatacenter/model/cedar/template-instance/TemplateInstance';

/**
 * A value's datatype is written as the Java library writes it. An IRI in the XSD namespace with a
 * local name is written as `xsd:` and that name, whether or not the library has a constant for it.
 * Any other IRI is written as it was read: the namespace IRI itself, which has no local name, and an
 * IRI that only begins as the namespace does. The two writers spell a datatype the same way, so JSON
 * and YAML agree. In YAML the name is plain only when the plain-scalar policy lists it, as in Java.
 *
 * Any other answer's type is a class. A class is written in full, whatever its namespace, and a
 * strict reader refuses a prefixed name there.
 */
const XSD = 'http://www.w3.org/2001/XMLSchema#';

const SHAPES: Record<string, { json: Record<string, string>; yaml: string }> = {
  literal: { json: { '@value': '42' }, yaml: '    value: "42"\n' },
  'controlled term': {
    json: { '@id': 'https://example.org/x', 'rdfs:label': 'X' },
    yaml: '    id: "https://example.org/x"\n    label: "X"\n',
  },
  link: { json: { '@id': 'https://example.org/x' }, yaml: '    id: "https://example.org/x"\n' },
  label: { json: { 'rdfs:label': 'X' }, yaml: '    label: "X"\n' },
  notation: { json: { 'skos:notation': 'n' }, yaml: '    notation: "n"\n' },
};

const shapeFor = (shape: string) => (shape === 'nativeBoolean' ? { json: { '@value': false }, yaml: '    value: false\n' } : SHAPES[shape]);

/** A field is a child of the instance; an attribute value is a member of the group A. */
const POSITIONS = ['field', 'attribute'] as const;
type Position = (typeof POSITIONS)[number];

const fromJson = (type: string, shape: string, position: Position): TemplateInstance =>
  CedarJsonReaders.getStrict()
    .getTemplateInstanceReader()
    .readFromObject({
      'schema:name': 'Typed',
      'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/t1',
      ...(position === 'attribute' ? { A: ['F'] } : {}),
      F: { ...shapeFor(shape).json, '@type': type },
    }).instance;

const yamlTypeKey = (shape: string): 'datatype' | 'instanceType' =>
  shape === 'literal' || shape === 'nativeBoolean' ? 'datatype' : 'instanceType';

const fromYaml = (type: string, shape: string, position: Position): TemplateInstance =>
  CedarYamlReaders.getStrict()
    .getTemplateInstanceReader()
    .readFromString(
      'type: instance\nname: Typed\nisBasedOn: "https://repo.metadatacenter.org/templates/t1"\n' +
        `children:${position === 'field' ? '' : '\n A:'}\n  F:\n    ${yamlTypeKey(shape)}: ${JSON.stringify(type)}\n` +
        shapeFor(shape).yaml,
    ).instance;

const READ = { JSON: fromJson, YAML: fromYaml };

const jsonType = (instance: TemplateInstance): unknown =>
  (CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any).F['@type'];

const yamlDatatypeLine = (instance: TemplateInstance, compact: boolean): string | undefined =>
  CedarWriters.yaml()
    .getStrict()
    .getTemplateInstanceWriter()
    .getAsYamlString(instance, compact)
    .match(/^ *(datatype|instanceType): .*$/m)?.[0]
    .trim();

/** The datatype as the JSON writer, the YAML writer and the compact YAML writer write it. */
const written = (instance: TemplateInstance) => ({
  json: jsonType(instance),
  yaml: yamlDatatypeLine(instance, false),
  compact: yamlDatatypeLine(instance, true),
});

/** An attribute takes a value, so the YAML form states neither shape that holds an IRI for one. */
const inForm = (shape: string, position: Position, format: keyof typeof READ) =>
  !(format === 'YAML' && position === 'attribute' && (shape === 'link' || shape === 'controlled term'));

/** Every combination of a datatype spelling with a value shape, a position and a source format. */
const combinations = <T extends unknown[]>(
  rows: T[],
  shapes: string[] = Object.keys(SHAPES),
): [...T, string, Position, keyof typeof READ][] =>
  rows.flatMap((row) =>
    shapes.flatMap((shape) =>
      POSITIONS.flatMap((position) =>
        (['JSON', 'YAML'] as const)
          .filter((format) => inForm(shape, position, format))
          .map((format) => [...row, shape, position, format] as [...T, string, Position, keyof typeof READ]),
      ),
    ),
  );

const RESOURCES = Object.keys(SHAPES).filter((shape) => shape !== 'literal');

describe('XSD datatype spelling in the instance writers', () => {
  test.each(['link', 'controlled term'])('YAML refuses a %s as an attribute', (shape) => {
    expect(() => READ.YAML('https://example.org/Class', shape, 'attribute')).toThrow(
      'An attribute takes a value, not an IRI at /children/A/F/id.',
    );
  });

  // The plain-scalar policy lists xsd:string, xsd:anyURI, xsd:int and xsd:boolean, as Java's XsdDatatype
  // does, and not the other three. The last differs from xsd:dateTime only in case, and XSD names are
  // case-sensitive.
  const PREFIXED: [string, string, string][] = [
    [XSD + 'string', 'xsd:string', 'xsd:string'],
    [XSD + 'anyURI', 'xsd:anyURI', 'xsd:anyURI'],
    [XSD + 'int', 'xsd:int', 'xsd:int'],
    [XSD + 'integer', 'xsd:integer', '"xsd:integer"'],
    [XSD + 'nonNegativeInteger', 'xsd:nonNegativeInteger', '"xsd:nonNegativeInteger"'],
    [XSD + 'DateTime', 'xsd:DateTime', '"xsd:DateTime"'],
  ];

  // The generic shapes include the text "42" and nonliteral nodes. None is a valid Boolean.
  const booleanTypes: [string][] = [[XSD + 'boolean'], ['xsd:boolean']];
  test.each(combinations(booleanTypes))('rejects %s on a %s %s read from %s', (type, shape, position, format) => {
    expect(() => READ[format](type, shape, position)).toThrow(/xsd:boolean/);
  });
  test.each(booleanTypes)('writes %s as xsd:boolean on a native Boolean field', (type) => {
    for (const read of Object.values(READ)) {
      const instance = read(type, 'nativeBoolean', 'field');
      expect(written(instance)).toEqual({ json: 'xsd:boolean', yaml: 'datatype: xsd:boolean', compact: 'datatype: xsd:boolean' });
    }
  });
  test.each(booleanTypes)('refuses %s on an attribute-value entry', (type) => {
    for (const read of Object.values(READ)) {
      expect(() => read(type, 'nativeBoolean', 'attribute')).toThrow(/attribute cannot have datatype xsd:boolean/i);
    }
  });

  test.each(combinations(PREFIXED, ['literal']))(
    'writes %s as %s (YAML %s) on a %s %s read from %s',
    (iri, prefixed, yamlScalar, shape, position, format) => {
      const yamlLine = `datatype: ${yamlScalar}`;
      expect(written(READ[format](iri, shape, position))).toEqual({ json: prefixed, yaml: yamlLine, compact: yamlLine });
    },
  );

  const ALREADY_PREFIXED = PREFIXED.map(([, prefixed, yamlScalar]): [string, string] => [prefixed, yamlScalar]);

  test.each(combinations(ALREADY_PREFIXED, ['literal']))(
    'keeps %s (YAML %s) on a %s %s read from %s',
    (prefixed, yamlScalar, shape, position, format) => {
      const yamlLine = `datatype: ${yamlScalar}`;
      expect(written(READ[format](prefixed, shape, position))).toEqual({ json: prefixed, yaml: yamlLine, compact: yamlLine });
    },
  );

  test.each(combinations(ALREADY_PREFIXED, RESOURCES))('refuses %s (YAML %s) as the class of a %s %s read from %s', (...row) => {
    const [prefixed, , shape, position, format] = row;
    expect(() => READ[format](prefixed, shape, position)).toThrow(/written in full, not a prefixed name/);
  });

  const XSD_CLASSES = PREFIXED.map(([iri]): [string] => [iri]);

  test.each(combinations(XSD_CLASSES, RESOURCES))('writes the class %s in full on a %s %s read from %s', (iri, shape, position, format) => {
    const yamlLine = `instanceType: "${iri}"`;
    expect(written(READ[format](iri, shape, position))).toEqual({ json: iri, yaml: yamlLine, compact: yamlLine });
  });

  const AS_WRITTEN: [string][] = [
    // The namespace has no local name, and a bare xsd: is not an IRI.
    [XSD],
    // The namespace ends at its #, so neither of these lies inside it.
    ['http://www.w3.org/2001/XMLSchema-datatypes#integer'],
    ['https://www.w3.org/2001/XMLSchema#integer'],
    // A datatype outside XSD altogether.
    ['https://example.org/type'],
  ];

  test.each(combinations(AS_WRITTEN))('writes %s as it is on a %s %s read from %s', (iri, shape, position, format) => {
    const yamlLine = `${yamlTypeKey(shape)}: "${iri}"`;
    expect(written(READ[format](iri, shape, position))).toEqual({ json: iri, yaml: yamlLine, compact: yamlLine });
  });

  test('a datatype written prefixed reads back unchanged through YAML', () => {
    const yamlWriter = CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
    for (const compact of [false, true]) {
      const yaml = yamlWriter.getAsYamlString(fromJson(XSD + 'integer', 'literal', 'field'), compact);
      const readers = compact ? CedarYamlReaders.getStrictForCompact() : CedarYamlReaders.getStrict();
      const reread = readers.getTemplateInstanceReader().readFromString(yaml).instance;

      expect(jsonType(reread)).toBe('xsd:integer');
      expect(yamlWriter.getAsYamlString(reread, compact)).toBe(yaml);
    }
  });

  test('the value writer a consumer calls spells a datatype and a class the same way', () => {
    const id = 'https://example.org/x';
    expect(JsonTemplateInstanceWriter.writeValueNode(new InstanceDataTypedAtom('42', XSD + 'integer'))).toEqual({
      '@value': '42',
      '@type': 'xsd:integer',
    });
    expect(JsonTemplateInstanceWriter.writeValueNode(new InstanceDataControlledAtom(id, 'X', XSD + 'anyURI'))).toEqual({
      '@id': id,
      'rdfs:label': 'X',
      '@type': XSD + 'anyURI',
    });
    expect(JsonTemplateInstanceWriter.writeValueNode(new InstanceDataLinkAtom(id, XSD + 'anyURI'))).toEqual({
      '@id': id,
      '@type': XSD + 'anyURI',
    });
    expect(JsonTemplateInstanceWriter.writeValueNode(new InstanceDataLabelAtom('X', XSD + 'string'))).toEqual({
      'rdfs:label': 'X',
      '@type': XSD + 'string',
    });
    expect(JsonTemplateInstanceWriter.writeValueNode(new InstanceDataNotationAtom('n', XSD + 'string'))).toEqual({
      '@type': XSD + 'string',
      'skos:notation': 'n',
    });
  });
});
