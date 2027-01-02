import { readFileSync } from 'node:fs';
import { CedarReaders, CedarWriters, JsonNode, PrefixedNames, YamlSourcePolicy } from '../../../../src';

const FULL = 'https://example.org/x/';
const PREFIX = 'ex:';

/** A template that states an IRI in every position where a reader refuses a prefixed name. */
const YAML = `type: template
name: "Root"
status: draft
version: 0.0.1
modelVersion: 1.6.0
instanceType:
  - "${FULL}Root"
  - "${FULL}Other"
children:
  - key: "part"
    type: element
    name: "Part"
    status: draft
    version: 0.0.1
    modelVersion: 1.6.0
    instanceType: "${FULL}Part"
    children:
      - key: "term"
        type: controlled-term-field
        name: "Term"
        status: draft
        version: 0.0.1
        modelVersion: 1.6.0
        datatype: iri
        default:
          id: "${FULL}default"
          label: "Default"
        values:
          - type: ontology
            vocabulary:
              acronym: "DOID"
              system: "bioportal"
              name: "Disease"
            exclusions:
              - "${FULL}excluded"
          - type: term
            termIri: "${FULL}class"
            termLabel: "Class"
            vocabulary:
              acronym: "DOID"
              system: "bioportal"
          - type: branch
            termBaseIri: "${FULL}branch"
            termBaseLabel: "Branch"
            vocabulary:
              acronym: "DOID"
              system: "bioportal"
              name: "Disease"
            termMaxDepth: 0
        actions:
          - action: delete
            termIri: "${FULL}action"
            vocabulary:
              acronym: "DOID"
              system: "bioportal"
              serviceUri: "https://example.org/DOID"
        configuration:
          propertyIri: "${FULL}term"
    configuration:
      propertyIri: "${FULL}part"
`;

const prefixed = (document: string): string => document.replaceAll(FULL, PREFIX);
const readYaml = (node: JsonNode) => CedarReaders.yaml().getStrict().getTemplateReader().readFromObject(node).template;
const readJson = (node: JsonNode) => CedarReaders.json().getStrict().getTemplateReader().readFromObject(node).template;
const yamlOf = (template: ReturnType<typeof readYaml>): string =>
  CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(template, false);
const jsonOf = (template: ReturnType<typeof readYaml>): JsonNode =>
  JSON.parse(JSON.stringify(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(template)));

describe('a template that states prefixed names', () => {
  const template = readYaml(YamlSourcePolicy.parse(YAML) as JsonNode);

  test('is refused by the readers as it is written', () => {
    expect(() => readYaml(YamlSourcePolicy.parse(prefixed(YAML)) as JsonNode)).toThrow(/written in full/);
    expect(() => readJson(JSON.parse(prefixed(JSON.stringify(jsonOf(template)))))).toThrow(/written in full/);
  });

  test('is read from YAML and written back with each name as it was', () => {
    const source = YamlSourcePolicy.parse(prefixed(yamlOf(template))) as JsonNode;
    PrefixedNames.replace(source);
    expect(yamlOf(PrefixedNames.restore(readYaml(source)))).toBe(prefixed(yamlOf(template)));
  });

  test('is read from JSON and written back with each name as it was', () => {
    const source = prefixed(JSON.stringify(jsonOf(template)));
    const document = JSON.parse(source) as JsonNode;
    PrefixedNames.replace(document);
    const restored = PrefixedNames.restore(readJson(document));
    expect(jsonOf(restored)).toEqual(JSON.parse(source));
  });

  test('has no other value changed, the datatypes of a JSON context included', () => {
    const document = jsonOf(template);
    const before = JSON.stringify(document);
    PrefixedNames.replace(document);
    expect(JSON.stringify(document)).toBe(before);
    expect(before).toContain('"enum":["xsd:string"]');
  });

  test('is the model that was read where it states none', () => {
    expect(PrefixedNames.restore(template)).toBe(template);
  });
});

test('leaves a stored template without prefixed names as it is', () => {
  const source = readFileSync('cedar-test-artifacts/artifacts/templates/038/template-038.json', 'utf8');
  const document = JSON.parse(source) as JsonNode;
  PrefixedNames.replace(document);
  expect(document).toEqual(JSON.parse(source));
});

describe('what a prefixed name is', () => {
  const replaced = (propertyIri: unknown): unknown => {
    const child = { propertyIri };
    PrefixedNames.replace(child);
    return child.propertyIri;
  };

  test.each(['https://schema.org/name', 'urn:a:b', 'doi:10.1000/182', 'mailto:a@b.org', 'name', '', null, '@nest', 5])(
    'leaves %j to the reader',
    (value) => expect(replaced(value)).toBe(value),
  );

  test('puts an IRI of its own in place of each name', () => {
    const names = ['schema:name', 'rdfs:label', 'ex:a%20b', 'SCHEMA:name'];
    expect(new Set(names.map(replaced)).size).toBe(names.length);
    for (const name of names) expect(replaced(name)).toMatch(/^urn:cedar:prefixed-name:/);
  });
});
