import { CedarJsonReaders, CedarYamlReaders, CedarWriters } from '../../../../../src';
import { SimpleYamlSerializer } from '../../../../../src/org/metadatacenter/io/writer/yaml/SimpleYamlSerializer';

describe('Strict instance values and canonical long keys', () => {
  const json = (field: object) =>
    CedarJsonReaders.getStrict()
      .getTemplateInstanceReader()
      .readFromString(
        JSON.stringify({
          'schema:name': 'Example',
          'schema:isBasedOn': 'https://example.org/t',
          field,
        }),
      );
  const yaml = (field: string) =>
    CedarYamlReaders.getStrict()
      .getTemplateInstanceReader()
      .readFromString('type: instance\nname: Example\nisBasedOn: https://example.org/t\nchildren:\n  field:\n' + field);
  // The YAML reader refuses a null value with no label before it looks at the id, as Java's does.
  test.each([null, 'same', 'different'])('rejects id/value coexistence even with value=%s', (value) => {
    expect(() => json({ '@id': 'https://example.org/term', '@value': value })).toThrow('both');
    expect(() => yaml(`    id: https://example.org/term\n    value: ${JSON.stringify(value)}\n`)).toThrow(
      value === null ? 'null is not a valid value' : 'both',
    );
  });
  test.each(['https://example.org/x\u0085', 'https://example.org/x#a#b', '://bit.ly/x', '1bad:value'])(
    'rejects Java-invalid URI %j in both readers',
    (id) => {
      expect(() => json({ '@id': id })).toThrow('Invalid URI');
      expect(() => yaml(`    id: ${JSON.stringify(id)}\n`)).toThrow('Invalid URI');
    },
  );
  test.each([
    'https://example.org/Niger\u00a0NER',
    'https://example.org/café',
    'https://example.org/Niger%C2%A0NER',
    'https://example.org/x#a%23b',
    'urn:example:value',
    '../relative',
  ])('keeps valid reference %s', (id) => {
    const instance = json({ '@id': id }).instance;
    expect((CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any).field['@id']).toBe(id);
  });
  const first = 'http://purl.bioontology.org/ontology/LNC/LA17713-1';
  const second = 'http://ncicb.nci.nih.gov/xml/owl/EVS/Thesaurus.owl#C3671';
  test.each([
    ['a literal', { '@value': 'Mark D Wilkinson' }],
    ['a controlled term', { '@id': 'http://ncicb.nci.nih.gov/xml/owl/EVS/Thesaurus.owl#C100069', 'rdfs:label': 'Cardiac Valve Injury' }],
    ['an IRI', { '@id': 'http://ncicb.nci.nih.gov/xml/owl/EVS/Thesaurus.owl#C100069' }],
    ['a label', { 'rdfs:label': 'Cardiac Valve Injury' }],
  ])('keeps two types on %s in both readers, as Java does', (_kind, field) => {
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
    const fromJson = writer.getAsJsonNode(json({ ...field, '@type': [first, second] }).instance) as any;
    expect(fromJson.field).toEqual({ ...field, '@type': [first, second] });
    const yamlField = Object.entries({ ...field })
      .map(([key, value]) => `    ${key === '@value' ? 'value' : key === '@id' ? 'id' : 'label'}: ${JSON.stringify(value)}\n`)
      .join('');
    const typeKey = '@value' in field ? 'datatype' : 'instanceType';
    const fromYaml = writer.getAsJsonNode(yaml(`    ${typeKey}:\n      - "${first}"\n      - "${second}"\n${yamlField}`).instance) as any;
    expect(fromYaml.field).toEqual({ ...field, '@type': [first, second] });
  });
  test('refuses datatype on resource answers and instanceType on literal answers', () => {
    expect(() => yaml(`    datatype: "${first}"\n    id: "https://example.org/term"\n`)).toThrow(
      /A resource value uses instanceType, not datatype/,
    );
    expect(() => yaml(`    datatype: "${first}"\n    label: "Cardiac Valve Injury"\n`)).toThrow(
      /A resource value uses instanceType, not datatype/,
    );
    expect(() => yaml(`    datatype: "${first}"\n    notation: "C100069"\n`)).toThrow(/A resource value uses instanceType, not datatype/);
    expect(() => yaml(`    instanceType: "${first}"\n    value: "hello"\n`)).toThrow(/A literal value uses datatype, not instanceType/);
  });
  test('holds the first of several types as the value type, and every one as its type list', () => {
    const instance = json({ 'skos:notation': 'C100069', '@type': [first, second] }).instance as any;
    expect(instance.dataContainer.values.field.type).toBe(first);
    expect(instance.dataContainer.values.field.typeList).toEqual([first, second]);
    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any;
    expect(written.field).toEqual({ '@type': [first, second], 'skos:notation': 'C100069' });
    const one = json({ '@value': 'x', '@type': [first] }).instance as any;
    expect(one.dataContainer.values.field.typeList).toEqual([]);
  });
  test.each<[string, unknown]>([
    ['an entry that is not text', [first, 7]],
    ['an empty entry', [first, '']],
    ['an empty list', []],
  ])('refuses a YAML datatype list with %s, as Java does', (_kind, datatypes) => {
    expect(() => yaml(`    datatype: ${JSON.stringify(datatypes)}\n    value: "x"\n`)).toThrow();
  });
  test('refuses a JSON type list with an entry that is not text, as Java does', () => {
    expect(() => json({ '@value': 'x', '@type': [first, 7] })).toThrow('must be text');
  });
  test.each([
    ['a string', 'http://www.w3.org/2001/XMLSchema#string'],
    ['a one-element list', ['http://www.w3.org/2001/XMLSchema#string']],
  ])('reads one type written as %s and writes it back as a string', (_form, type) => {
    const instance = json({ '@value': 'text', '@type': type }).instance;
    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any;
    // The writer spells an XSD datatype prefixed, as Java's does.
    expect(written.field['@type']).toBe('xsd:string');
  });
  // Java's reader takes a repeated child to be all elements or all fields, as its first entry is.
  // Read entry by entry, a mixed list came out as something neither a template nor Java would make.
  test.each([
    ['an element then a field', '    - children:\n        inner: {value: "x"}\n    - value: "y"\n'],
    ['a field then an element', '    - value: "y"\n    - children:\n        inner: {value: "x"}\n'],
    ['an element stub then a field', '    - type: element-instance\n    - value: "y"\n'],
    ['a field then an element stub', '    - value: "y"\n    - type: element-instance\n'],
  ])('rejects a repeated child that lists %s', (_order, entries) => {
    expect(() => yaml(entries)).toThrow(/repeated child at \/children\/field\[1\] mixes element and field entries/);
  });
  test('rejects a mixed list inside a nested element as well', () => {
    expect(() => yaml('    children:\n      list:\n        - children: {inner: {value: "x"}}\n        - value: "y"\n')).toThrow(
      /repeated child at \/children\/field\/children\/list\[1\] mixes element and field entries/,
    );
  });
  test.each([
    ['fields', '    - value: "y"\n    - value: "z"\n', 2],
    ['elements', '    - children:\n        inner: {value: "x"}\n    - type: element-instance\n', 2],
  ])('still reads a repeated child that lists only %s', (_kind, entries, count) => {
    expect(yaml(entries).instance.dataContainer.values.field).toHaveLength(count);
  });
  test.each([
    ['an empty entry', '      - ""\n      - "https://example.org/d"\n', 'Invalid datatype "" at /children/field/datatype.'],
    ['an entry that is not text', '      - 5\n', 'Each datatype must be a string at /children/field/datatype.'],
  ])('refuses a datatype list with %s, as Java does', (_what, entries, message) => {
    expect(() => yaml(`    datatype:\n${entries}    value: "x"\n`)).toThrow(message);
  });
  const typed = (instanceType: string, at = '') =>
    CedarYamlReaders.getStrict()
      .getTemplateInstanceReader()
      .readFromString(
        'type: instance\nname: Example\nisBasedOn: https://example.org/t\n' +
          (at === '' ? `instanceType: ${instanceType}\nchildren:\n  field:\n    value: "x"\n` : '') +
          (at === ''
            ? ''
            : `children:\n  el:\n    type: element-instance\n    instanceType: ${instanceType}\n    children:\n      f: {value: "x"}\n`),
      );
  test.each([
    ['empty', '[]', 'An empty list ([]) is not a valid value at /instanceType; omit the key if the value is unknown.'],
    ['a number', '5', 'An instance type must be an IRI string at /instanceType.'],
    ['a list holding a number', '[5]', 'An instance type must be an IRI string at /instanceType.'],
    ['relative', '"rel"', 'Invalid URI at "/instanceType": an identifier must be an absolute IRI.'],
  ])('refuses instance types that are %s, as Java does', (_what, stated, message) => {
    expect(() => typed(stated)).toThrow(message);
  });
  test("refuses an element's empty instance types at the element", () => {
    expect(() => typed('[]', 'el')).toThrow('An empty list ([]) is not a valid value at /children/el/instanceType;');
  });
  test('keeps several instance types in order', () => {
    const instance = typed('["https://example.org/a", "https://example.org/b"]').instance;
    expect((CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any)['@type']).toEqual([
      'https://example.org/a',
      'https://example.org/b',
    ]);
  });
  test.each([
    ['a language', '    language: "en"\n', { '@language': 'en' }],
    ['a preferred label', '    prefLabel: "P"\n', { 'skos:prefLabel': 'P' }],
  ])('keeps %s an unfilled value states, as Java does', (_what, field, written) => {
    const instance = yaml(field).instance;
    expect((CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as any).field).toEqual(written);
  });
  test.each(['a', 'é', '😀'])('matches the Java long-key boundary for %s', (character) => {
    for (const count of [63, 64, 127, 128, 129]) {
      const key = character.repeat(count);
      const text = SimpleYamlSerializer.serialize({ [key]: { value: 'kept' } });
      expect(text.startsWith('? ')).toBe(key.length >= 128);
      expect(text).toContain('value: "kept"');
    }
  });
  // Each contradiction shows without the template, and the validator refuses it on every field.
  test.each([
    ['a language beside a datatype', '    value: "x"\n    datatype: xsd:string\n    language: "en"\n', '/children/field/language'],
    ['a language beside an id', '    id: "https://example.org/x"\n    language: "en"\n', '/children/field/language'],
    ['the datatype iri beside a value', '    value: "x"\n    datatype: iri\n', '/children/field/datatype'],
    [
      'one instance type twice',
      `    id: "https://example.org/x"\n    instanceType: ["${first}", "${second}", "${first}"]\n`,
      '/children/field/instanceType',
    ],
    ['an empty language', '    value: "x"\n    language: ""\n', '/children/field/language'],
  ])('refuses %s', (_what, field, path) => {
    expect(() => yaml(field)).toThrow(path);
  });
  test('writes no language where the instance states an empty one', () => {
    const instance = json({ '@value': 'x', '@language': '' }).instance;
    for (const compact of [false, true])
      expect(CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instance, compact)).not.toContain('language');
  });
  const document = (body: string) => () =>
    CedarYamlReaders.getStrict()
      .getTemplateInstanceReader()
      .readFromString(`type: instance\nname: Example\nisBasedOn: https://example.org/t\n${body}`);
  test('reads an element occurrence that states its type beside its children as one that leaves it out', () => {
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
    const occurrence = (type: string) => document(`children:\n  Block:\n${type}    children:\n      f: {value: "x"}\n`);
    expect(writer.getAsJsonNode(occurrence('    type: element-instance\n')().instance)).toEqual(
      writer.getAsJsonNode(occurrence('')().instance),
    );
    for (const type of ['instance', 'element', '""']) expect(occurrence(`    type: ${type}\n`)).toThrow('/children/Block/type');
    expect(document('children:\n  Block: {type: element-instance, children: {}}\n')).toThrow('/children/Block/children');
  });
  test('refuses an attribute-value group that has the name of a child, at the root and in an element', () => {
    expect(document('children:\n  G: {value: "x"}\nattributeGroups:\n  G:\n    a: {value: "1"}\n')).toThrow(
      'An attribute-value group has the name of a child at /attributeGroups/G.',
    );
    expect(document('children:\n  Block:\n    children:\n      G: {value: "x"}\n    attributeGroups:\n      G:\n        a: {value: "1"}\n')).toThrow(
      'An attribute-value group has the name of a child at /children/Block/attributeGroups/G.',
    );
  });
});
