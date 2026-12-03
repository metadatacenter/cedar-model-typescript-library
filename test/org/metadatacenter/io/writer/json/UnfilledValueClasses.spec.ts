import { CedarReaders, CedarWriters, InstanceDataEmptyAtom, JsonNode } from '../../../../../../src';

// An unfilled IRI-valued field may state classes under `@type`, as one string or as a list. The
// validator accepts either, and the Java artifact library keeps them. The reader holds such a value
// as unfilled, and the writer writes its classes back, so the document reads back as it was stored.
// The YAML form omits an unfilled value, in both libraries.

const FIRST = 'https://example.org/classes/First';
const SECOND = 'https://example.org/classes/Second';

const instanceWith = (value: JsonNode): JsonNode => ({
  '@context': { rdfs: 'http://www.w3.org/2000/01/rdf-schema#', Term: 'https://example.org/properties/Term' },
  '@id': 'https://example.org/instances/i1',
  'schema:isBasedOn': 'https://example.org/templates/t1',
  'schema:name': 'Instance',
  'schema:description': '',
  Term: value,
});

const read = (value: JsonNode) => CedarReaders.json().getStrict().getTemplateInstanceReader().readFromObject(instanceWith(value));

describe('the classes of an unfilled value', () => {
  test.each([[{ '@type': [FIRST, SECOND] }], [{ '@type': FIRST }]])('%j is read as unfilled and written back', (value) => {
    const result = read(value);
    expect(result.parsingResult.wasSuccessful()).toBe(true);
    const atom = result.instance.dataContainer.values.Term;
    expect(atom).toBeInstanceOf(InstanceDataEmptyAtom);
    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(result.instance);
    expect(written.Term).toEqual(value);
  });

  test('a list of one class is written as the class', () => {
    const written = CedarWriters.json()
      .getStrict()
      .getTemplateInstanceWriter()
      .getAsJsonNode(read({ '@type': [FIRST] }).instance);
    expect(written.Term).toEqual({ '@type': FIRST });
  });

  test('a value without classes is written as an empty object', () => {
    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(read({}).instance);
    expect(written.Term).toEqual({});
  });

  test('the YAML form omits the unfilled value', () => {
    const yaml = CedarWriters.yaml()
      .getStrict()
      .getTemplateInstanceWriter()
      .getAsYamlString(read({ '@type': [FIRST, SECOND] }).instance);
    expect(yaml).not.toContain('Term');
  });
});

// An unfilled value may also state a language or a preferred label. The Java artifact library keeps
// either and writes it back. The YAML form writes a preferred label and leaves out a value holding
// only a language, in both libraries.
describe('the language and preferred label of an unfilled value', () => {
  const writer = () => CedarWriters.json().getStrict().getTemplateInstanceWriter();
  const yamlWriter = () => CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
  const yamlReader = () => CedarReaders.yaml().getStrict().getTemplateInstanceReader();

  test.each([
    [{ '@language': 'fr' }],
    [{ 'skos:prefLabel': 'eyelid disease' }],
    [{ '@type': [FIRST, SECOND], '@language': 'fr', 'skos:prefLabel': 'eyelid disease' }],
  ])('%j is read as unfilled and written back', (value) => {
    const result = read(value);
    expect(result.parsingResult.wasSuccessful()).toBe(true);
    expect(result.instance.dataContainer.values.Term).toBeInstanceOf(InstanceDataEmptyAtom);
    expect(writer().getAsJsonNode(result.instance).Term).toEqual(value);
  });

  test('a preferred label survives the YAML form', () => {
    const yaml = yamlWriter().getAsYamlString(read({ 'skos:prefLabel': 'eyelid disease' }).instance);
    expect(yaml).toContain('prefLabel: "eyelid disease"');
    const restored = yamlReader().readFromString(yaml).instance;
    expect(restored.dataContainer.values.Term).toBeInstanceOf(InstanceDataEmptyAtom);
    expect(writer().getAsJsonNode(restored).Term).toEqual({ 'skos:prefLabel': 'eyelid disease' });
  });

  test('a language alone is left out of the YAML form', () => {
    expect(yamlWriter().getAsYamlString(read({ '@language': 'fr' }).instance)).not.toContain('Term');
  });

  test('a language read from YAML is kept beside a preferred label', () => {
    const yaml = yamlWriter().getAsYamlString(read({ 'skos:prefLabel': 'cohorte', '@language': 'fr' }).instance);
    expect(writer().getAsJsonNode(yamlReader().readFromString(yaml).instance).Term).toEqual({
      '@language': 'fr',
      'skos:prefLabel': 'cohorte',
    });
  });
});
