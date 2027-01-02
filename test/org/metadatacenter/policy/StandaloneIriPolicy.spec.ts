import {
  CedarJsonReaders,
  CedarReaders,
  CedarWriters,
  CedarYamlReaders,
  InstanceValidator,
  JsonNode,
  JsonPath,
  JsonTemplateReader,
} from '../../../../src';
import { SchemaArtifactValidator } from '../../../../src/schema';
import { StandaloneIriPolicy } from '../../../../src/org/metadatacenter/policy/StandaloneIriPolicy';

/**
 * The IRI of a property, a term or a class is written in full. The rule matrix holds each position of a
 * template, an element, a field and an instance to Java's verdicts. These cases cover the rest: the
 * accepted forms, a value constraint of its own, the two positions the rule leaves alone, and the
 * compatibility reader, which still opens a stored artifact that breaks it.
 */
const FULL = 'https://schema.org/name';
const PREFIXED = 'schema:name';

describe('a standalone IRI', () => {
  test.each([
    FULL,
    'HTTPS://schema.org/name',
    'urn:a:b',
    'mailto:a@example.org',
    'doi:10.1000/182',
    'did:web:example.org',
    'tag:example.org,2026:name',
    'tel:+1',
    'data:,name',
    'info:/name',
  ])('is %s', (value) => {
    expect(StandaloneIriPolicy.isStandalone(value)).toBe(true);
    expect(() => StandaloneIriPolicy.assertStandalone(value, 'key')).not.toThrow();
  });

  test.each([PREFIXED, 'rdfs:label', 'xsd:string', 'doi:name', 'tag:name'])('is not the prefixed name %s', (value) => {
    expect(StandaloneIriPolicy.isStandalone(value)).toBe(false);
    expect(() => StandaloneIriPolicy.assertStandalone(value, 'key')).toThrow(/written in full, not a prefixed name/);
  });

  test.each(['', 'name', 'schema:', '@nest', 'https://schema.org/a b'])('is not %j', (value) => {
    expect(StandaloneIriPolicy.isStandalone(value)).toBe(false);
    expect(StandaloneIriPolicy.requirement(value)).toBe('must be an absolute IRI');
    expect(() => StandaloneIriPolicy.assertStandalone(value, 'key')).toThrow();
  });

  test('is absent where the value is null', () => {
    expect(() => StandaloneIriPolicy.assertStandalone(null, 'key')).not.toThrow();
    expect(StandaloneIriPolicy.isStandalone(null)).toBe(false);
  });
});

/** A template with a controlled-term field, and the instance that answers it. */
const TEMPLATE = `type: template
name: Study
id: "https://repo.metadatacenter.org/templates/00000000-0000-4000-8000-000000000001"
status: draft
version: 0.0.1
modelVersion: 1.6.0
children:
  - key: Topic
    type: controlled-term-field
    name: Topic
    status: draft
    version: 0.0.1
    modelVersion: 1.6.0
    values:
      - type: term
        vocabulary:
          acronym: SCHEMA
          system: bioportal
        termLabel: Name
        termIri: "${FULL}"
    configuration:
      propertyIri: "https://schema.org/about"
`;

const templateReader = CedarYamlReaders.getStrict().getTemplateReader();
const template = () => templateReader.readFromString(TEMPLATE).template;
const json = (): any => JSON.parse(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonString(template()));

/** Each place a template holds the IRI, as the JSON form states it. */
const POSITIONS: [string, (document: any) => void][] = [
  ['a property IRI', (d) => (d.properties['@context'].properties.Topic.enum = [PREFIXED])],
  ['a class', (d) => (d.properties.Topic._valueConstraints.classes[0].uri = PREFIXED)],
  ['a default term', (d) => (d.properties.Topic._valueConstraints.defaultValue = { termUri: PREFIXED, 'rdfs:label': 'Name' })],
];

describe('a stored template that states a prefixed name', () => {
  test.each(POSITIONS)('is refused by the strict reader and the validator for %s', (_position, change) => {
    const document = json();
    change(document);
    expect(() => CedarJsonReaders.getStrict().getTemplateReader().readFromObject(document)).toThrow(/prefixed name/);
    const verdict = SchemaArtifactValidator.validate(document, 'template');
    expect(verdict.canSave).toBe(false);
    expect(verdict.findings.map((finding) => finding.message).join()).toMatch(/written in full, not a prefixed name/);
  });

  test.each(POSITIONS)('is opened by the compatibility reader for %s, and written back as it is stored', (_position, change) => {
    const document = json();
    change(document);
    const read = JsonTemplateReader.getFebruary2024().readFromObject(structuredClone(document)).template;
    expect(JSON.parse(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonString(read))).toEqual(document);
  });
});

describe('an instance of it', () => {
  const instance = (topic: JsonNode, iri = 'https://schema.org/about'): any => ({
    '@context': { ...(structuredClone(CONTEXT) as object), Topic: iri },
    '@id': 'https://repo.metadatacenter.org/template-instances/1',
    'schema:name': 'Study 1',
    'schema:description': '',
    'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/00000000-0000-4000-8000-000000000001',
    'pav:createdOn': null,
    'pav:createdBy': null,
    'pav:lastUpdatedOn': null,
    'oslc:modifiedBy': null,
    Topic: topic,
  });
  const CONTEXT = JSON.parse(
    CedarWriters.json()
      .getStrict()
      .getTemplateInstanceWriter()
      .getAsJsonString(
        CedarYamlReaders.getStrict()
          .getTemplateInstanceReader()
          .readFromString(
            'type: instance\nname: Study 1\nisBasedOn: "https://repo.metadatacenter.org/templates/00000000-0000-4000-8000-000000000001"\n',
          ).instance,
      ),
  )['@context'];
  const strict = CedarJsonReaders.getStrict().getTemplateInstanceReader();
  const compatible = CedarReaders.json().getFebruary2024().getTemplateInstanceReader();
  const judged = (document: JsonNode) =>
    InstanceValidator.validateReport(compatible.readFromObject(document, undefined as never).instance, template(), json());

  test("may identify its answer with any absolute IRI, which the rule doesn't cover", () => {
    const document = instance({ '@id': PREFIXED, 'rdfs:label': 'Name' });
    expect(() => strict.readFromObject(document)).not.toThrow();
    expect(judged(document).canSave).toBe(true);
  });

  test('states the property of a field in full, whether or not the field is answered', () => {
    for (const topic of [{ '@id': FULL, 'rdfs:label': 'Name' }, {}]) {
      const document = instance(topic, PREFIXED);
      expect(() => strict.readFromObject(document)).toThrow(/prefixed name/);
      expect(judged(document).canSave).toBe(false);
      expect(judged(document).findings.map((finding) => finding.message)).toContain(
        'A property IRI must be an IRI written in full, not a prefixed name such as schema:name.',
      );
    }
  });
});

describe('a value constraint of its own', () => {
  const definition = (entry: string) => `type: value-constraint
id: "https://repo.metadatacenter.org/value-constraints/00000000-0000-4000-8000-000000000001"
name: Topics
status: draft
version: 0.0.1
modelVersion: 1.7.0
datatype: iri
values:
${entry}`;
  const CLASS = (iri: string) => `  - type: term
    vocabulary:
      acronym: SCHEMA
      system: bioportal
    termLabel: Name
    termIri: "${iri}"
`;
  const BRANCH = (iri: string) => `  - type: branch
    vocabulary:
      acronym: SCHEMA
      system: bioportal
      name: Schema.org
    termBaseLabel: Name
    termBaseIri: "${iri}"
    termMaxDepth: 0
`;
  const yaml = CedarYamlReaders.getStrict().getValueConstraintReader();
  const jsonReader = CedarJsonReaders.getStrict().getValueConstraintReader();

  test.each([
    ['a term', CLASS],
    ['the root of a branch', BRANCH],
  ])('states %s in full', (_position, entry) => {
    const read = yaml.readFromString(definition(entry(FULL))).valueConstraint;
    const stored = CedarWriters.json().getStrict().getValueConstraintWriter().getAsJsonString(read);
    expect(SchemaArtifactValidator.validate(JSON.parse(stored), 'value-constraint').findings).toEqual([]);

    expect(() => yaml.readFromString(definition(entry(PREFIXED)))).toThrow(/prefixed name/);
    const prefixed = JSON.parse(stored.replaceAll(FULL, PREFIXED));
    expect(() => jsonReader.readFromObject(prefixed, new JsonPath())).toThrow(/prefixed name/);
    expect(SchemaArtifactValidator.validate(prefixed, 'value-constraint').canSave).toBe(false);
  });
});
