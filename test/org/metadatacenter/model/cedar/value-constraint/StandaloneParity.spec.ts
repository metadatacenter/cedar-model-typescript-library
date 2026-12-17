import {
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  JsonNode,
  SchemaExtensions,
  ValueConstraintDatatype,
} from '../../../../../../src/index';
import { SchemaArtifactValidator } from '../../../../../../src/schema';

const jsonWriter = CedarWriters.json().getStrict().getValueConstraintWriter();
const jsonReader = CedarReaders.json().getStrict().getValueConstraintReader();
const yamlWriter = CedarWriters.yaml().getStrict().getValueConstraintWriter();
const yamlReader = CedarReaders.yaml().getStrict().getValueConstraintReader();

function definition(): JsonNode {
  return structuredClone(
    jsonWriter.getAsJsonNode(
      CedarBuilders.valueConstraintBuilder()
        .withSchemaName('Study code')
        .withSchemaDescription('Specimen code')
        .withDatatype(ValueConstraintDatatype.STRING)
        .build(),
    ),
  );
}

describe('standalone definition parity', () => {
  test('an extension prefix survives the JSON and full YAML round trips', () => {
    const source = definition();
    (source['@context'] as JsonNode).sample = 'https://example.org/sample/';
    expect(SchemaArtifactValidator.validate(source).canSave).toBe(true);
    const model = jsonReader.readFromObject(source).valueConstraint;
    expect(jsonWriter.getAsJsonNode(model)['@context']).toEqual(source['@context']);
    const yaml = yamlWriter.getAsYamlString(model, false);
    expect(jsonWriter.getAsJsonNode(yamlReader.readFromString(yaml).valueConstraint)['@context']).toEqual(source['@context']);
  });

  test('builders and readers only accept prefixes from a standalone extension block', () => {
    const prefixes = { sample: 'https://example.org/sample/' };
    const properties = { 'sample:note': 'unsupported' };
    const builder = CedarBuilders.valueConstraintBuilder().withSchemaName('Example').withDatatype(ValueConstraintDatatype.STRING);
    const standard = builder.build();
    const extended = builder.withExtensions(new SchemaExtensions(prefixes)).build();
    expect(extended.equals(standard)).toBe(false);
    expect(extended.equals(extended.clone())).toBe(true);
    expect(() => builder.withExtensions(new SchemaExtensions(prefixes, properties))).toThrow('extension properties');
    const node = { ...definition(), '@context': { ...(definition()['@context'] as JsonNode), ...prefixes }, ...properties };
    expect(() => jsonReader.readFromObject(node)).toThrow('Unexpected key');
    expect(() =>
      yamlReader.readFromObject({
        type: 'value-constraint',
        name: 'Example',
        modelVersion: '1.7.0',
        datatype: 'xsd:string',
        extensions: { prefixes, properties },
      }),
    ).toThrow('extension properties');
  });

  test('rejects top-level @nest, invalid extension namespaces and shadowed prefixes', () => {
    const source = definition();
    const context = source['@context'] as JsonNode;
    for (const invalid of [
      { ...source, '@nest': {} },
      { ...source, '@context': { ...context, sample: 'relative' } },
      { ...source, '@context': { ...context, schema: 'https://example.org/shadow/' } },
    ]) {
      expect(SchemaArtifactValidator.validate(invalid).canSave).toBe(false);
      expect(() => jsonReader.readFromObject(invalid)).toThrow();
    }
  });

  test('coded identifiers, exclusions and links require absolute IRIs at their own paths', () => {
    const base = { sourceAcronym: 'EX', sourceIri: 'urn:source:example' };
    const terms = { ...base, termBaseLabel: 'Listed codes', termBaseIri: 'urn:codes:listed' };
    const entries = [
      { ...base, type: 'class', termIri: 'urn:code:sample', termType: 'class', termLabel: 'Sample' },
      { ...terms, type: 'branch', sourceName: 'Example', termMaxDepth: 3 },
      {
        ...base,
        type: 'ontology',
        sourceName: 'Example',
        sourceUri: 'urn:ontology:example',
        exclusions: ['urn:code:hidden'],
        links: { landingPage: 'https://example.org/', icon: 'https://example.org/icon' },
      },
    ];
    const source = { ...definition(), _valueConstraints: { datatype: 'iri', values: entries } };
    expect(SchemaArtifactValidator.validate(source).canSave).toBe(true);
    const withValueSet = { ...definition(), _valueConstraints: { datatype: 'iri', values: [{ ...terms, type: 'valueSet' }] } };
    expect(SchemaArtifactValidator.validate(withValueSet).canSave).toBe(false);
    expect(() => jsonReader.readFromObject(withValueSet)).toThrow();
    const paths = [
      ['termIri', 'sourceIri'],
      ['termBaseIri', 'sourceIri'],
      ['sourceUri', 'sourceIri', 'exclusions/0', 'links/landingPage', 'links/icon'],
    ];
    paths.forEach((keys, index) => {
      for (const key of keys) {
        const invalid = structuredClone(source);
        const [field, child] = key.split('/');
        const entry = invalid._valueConstraints.values[index] as JsonNode;
        if (child) (entry[field] as JsonNode)[child] = 'relative';
        else entry[field] = 'relative';
        const result = SchemaArtifactValidator.validate(invalid);
        expect(result.canSave).toBe(false);
        expect(result.findings).toContainEqual(expect.objectContaining({ path: `/_valueConstraints/values/${index}/${key}` }));
      }
    });
  });
});
