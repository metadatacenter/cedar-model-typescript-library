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

  test('coded identifiers, references and links require absolute IRIs at their own paths, in values, intersections and exclude', () => {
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
        links: { landingPage: 'https://example.org/', icon: 'https://example.org/icon' },
      },
      {
        type: 'intersection',
        of: [
          { ...base, type: 'class', termIri: 'urn:code:approved', termType: 'class', termLabel: 'Approved' },
          { type: 'reference', id: 'https://repo.metadatacenter.org/value-constraints/approved', version: '2.0.0' },
        ],
      },
    ];
    const exclude = [{ ...base, type: 'class', termIri: 'urn:code:hidden', termType: 'class', termLabel: 'Hidden' }];
    const source = { ...definition(), _valueConstraints: { datatype: 'iri', values: entries, exclude } };
    expect(SchemaArtifactValidator.validate(source).canSave).toBe(true);
    expect(jsonReader.readFromObject(source).valueConstraint.rules.isComposed).toBe(true);
    // Per-ontology exclusions are retired on standalone definitions: the field-wide exclude replaces them.
    const withExclusions = structuredClone(source);
    (withExclusions._valueConstraints.values[2] as JsonNode).exclusions = ['urn:code:hidden'];
    expect(SchemaArtifactValidator.validate(withExclusions).canSave).toBe(false);
    expect(() => jsonReader.readFromObject(withExclusions)).toThrow(/exclusions/);
    const composedPaths: [string, (copy: typeof source) => void][] = [
      ['/_valueConstraints/values/3/of/0/termIri', (copy) => (((copy._valueConstraints.values[3] as JsonNode).of as JsonNode[])[0].termIri = 'relative')],
      ['/_valueConstraints/values/3/of/1/id', (copy) => (((copy._valueConstraints.values[3] as JsonNode).of as JsonNode[])[1].id = 'relative')],
      ['/_valueConstraints/exclude/0/termIri', (copy) => ((copy._valueConstraints.exclude[0] as JsonNode).termIri = 'relative')],
      ['/_valueConstraints/exclude/0/sourceIri', (copy) => ((copy._valueConstraints.exclude[0] as JsonNode).sourceIri = 'relative')],
    ];
    for (const [path, edit] of composedPaths) {
      const invalid = structuredClone(source);
      edit(invalid);
      const result = SchemaArtifactValidator.validate(invalid);
      expect(result.canSave).toBe(false);
      expect(result.findings).toContainEqual(expect.objectContaining({ path }));
    }
    const withValueSet = { ...definition(), _valueConstraints: { datatype: 'iri', values: [{ ...terms, type: 'valueSet' }] } };
    expect(SchemaArtifactValidator.validate(withValueSet).canSave).toBe(false);
    expect(() => jsonReader.readFromObject(withValueSet)).toThrow();
    const paths = [
      ['termIri', 'sourceIri'],
      ['termBaseIri', 'sourceIri'],
      ['sourceUri', 'sourceIri', 'links/landingPage', 'links/icon'],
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
