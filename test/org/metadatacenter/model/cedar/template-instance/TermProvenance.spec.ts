import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  InstanceDataControlledAtom,
  InstanceDataLinkAtom,
  InstanceDataStringAtom,
  JsonNode,
  JsonTemplateInstanceReader,
  JsonTemplateInstanceWriter,
  JsonTemplateReader,
  TemplateInstance,
  TermProvenance,
  TermProvenancePolicy,
  TermProvenances,
} from '../../../../../../src';
import { CedarJsonWriters } from '../../../../../../src/org/metadatacenter/io/writer/json/CedarJsonWriters';
import { SchemaArtifactValidator } from '../../../../../../src/org/metadatacenter/model/cedar/validation/SchemaArtifactValidator';
import { YamlKeyTracking } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlKeyTracking';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';

type Node = Record<string, unknown>;

const DOID = 'http://purl.obolibrary.org/obo/DOID_9351';
const PROVENANCE: TermProvenance = {
  sourceSystem: 'bioportal',
  sourceIri: 'http://purl.obolibrary.org/obo/doid',
  version: { id: '63ef56df1a', effectiveDate: '2026-07-01', declaredVersion: '1.40' },
};

/** A minimal instance whose `Disease` holds `value` and whose repeated `Authors` holds `authors`. */
function document(value: unknown, authors: unknown[] = []): Node {
  return {
    '@context': {
      Disease: 'https://schema.metadatacenter.org/properties/disease',
      Authors: 'https://schema.metadatacenter.org/properties/authors',
    },
    Disease: value,
    Authors: authors,
    'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/1',
    'schema:name': 'Instance',
    'schema:description': '',
  };
}

function term(): Node {
  return {
    '@id': DOID,
    'rdfs:label': 'diabetes mellitus',
    'skos:notation': 'DOID:9351',
    sourceSystem: 'bioportal',
    sourceIri: 'http://purl.obolibrary.org/obo/doid',
    version: { id: '63ef56df1a', effectiveDate: '2026-07-01', declaredVersion: '1.40' },
  };
}

const ORCID: Node = { '@id': 'https://orcid.org/0000-0002-1825-0097', sourceSystem: 'orcid', sourceIri: 'https://orcid.org/' };

const readJson = (source: Node): TemplateInstance =>
  CedarReaders.json()
    .getStrict()
    .getTemplateInstanceReader()
    .readFromObject(source as JsonNode).instance;
const writeJson = (instance: TemplateInstance): string =>
  CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance);
const readYaml = (source: string, compact = false): TemplateInstance =>
  (compact ? CedarReaders.yaml().getStrictForCompact() : CedarReaders.yaml().getStrict()).getTemplateInstanceReader().readFromString(source)
    .instance;
const writeYaml = (instance: TemplateInstance, compact = false): string =>
  CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instance, compact);

describe('the provenance an IRI-valued atom carries', () => {
  test('is none on a constructed atom', () => {
    for (const atom of [new InstanceDataControlledAtom(DOID, 'diabetes mellitus'), new InstanceDataLinkAtom(DOID)]) {
      expect([atom.sourceSystem, atom.sourceIri, atom.version]).toEqual([null, null, null]);
      expect(TermProvenances.of(atom)).toBe(TermProvenancePolicy.NONE);
    }
    expect(TermProvenances.of(new InstanceDataStringAtom('x'))).toBe(TermProvenancePolicy.NONE);
  });

  test('is set on a changed copy that keeps everything else', () => {
    const atom = readJson(document({ '@id': DOID, 'rdfs:label': 'diabetes mellitus', 'skos:notation': 'DOID:9351' })).dataContainer.values
      .Disease as InstanceDataControlledAtom;
    const changed = TermProvenances.withProvenance(atom, PROVENANCE);
    expect(changed).toBeInstanceOf(InstanceDataControlledAtom);
    expect(changed).not.toBe(atom);
    expect(Object.isFrozen(changed)).toBe(true);
    expect(Object.isFrozen(changed.version)).toBe(true);
    expect([changed.id, changed.label, changed.notation]).toEqual([DOID, 'diabetes mellitus', 'DOID:9351']);
    expect(TermProvenances.of(changed)).toEqual(PROVENANCE);
    expect(TermProvenances.of(atom)).toBe(TermProvenancePolicy.NONE);
    expect(() => {
      (changed as { sourceSystem: string | null }).sourceSystem = 'other';
    }).toThrow(TypeError);
  });

  test('is replaced as a whole and cleared', () => {
    const atom = TermProvenances.withProvenance(new InstanceDataLinkAtom(ORCID['@id'] as string), PROVENANCE);
    const replaced = TermProvenances.withProvenance(atom, { sourceSystem: 'orcid', sourceIri: 'https://orcid.org/', version: null });
    expect(TermProvenances.of(replaced)).toEqual({ sourceSystem: 'orcid', sourceIri: 'https://orcid.org/', version: null });
    const cleared = TermProvenances.cleared(replaced);
    expect(TermProvenances.of(cleared)).toBe(TermProvenancePolicy.NONE);
    expect(TermProvenances.cleared(cleared)).toBe(cleared);
    expect(TermProvenances.of(TermProvenances.withProvenance(atom, TermProvenancePolicy.NONE))).toBe(TermProvenancePolicy.NONE);
    expect(TermProvenances.isCarrier(atom)).toBe(true);
    expect(TermProvenances.isCarrier(new InstanceDataStringAtom('x'))).toBe(false);
  });

  test.each([
    { sourceSystem: '', sourceIri: null, version: null },
    { sourceSystem: null, sourceIri: '', version: null },
    { sourceSystem: null, sourceIri: 'not an iri', version: null },
    { sourceSystem: null, sourceIri: null, version: { id: '' } },
    { sourceSystem: null, sourceIri: null, version: { id: ' \t' } },
  ])('refuses provenance no reader reads back: %j', (provenance) => {
    expect(() => TermProvenances.withProvenance(new InstanceDataLinkAtom(DOID), provenance)).toThrow('Invalid vocabulary provenance');
  });

  test('refuses an atom without an IRI', () => {
    const atom = InstanceDataLinkAtom.fromParsedNode(null);
    expect(() => TermProvenances.withProvenance(atom, PROVENANCE)).toThrow('holds an IRI');
  });
});

describe('JSON', () => {
  test('reads each value with its own provenance', () => {
    const values = readJson(document(term(), [ORCID, {}])).dataContainer.values;
    expect(TermProvenances.of(values.Disease)).toEqual(PROVENANCE);
    const [orcid, empty] = values.Authors as unknown[];
    expect(TermProvenances.of(orcid)).toEqual({ sourceSystem: 'orcid', sourceIri: 'https://orcid.org/', version: null });
    expect(TermProvenances.of(empty)).toBe(TermProvenancePolicy.NONE);
  });

  test('writes the keys after skos:prefLabel, in order, whatever order the source stated', () => {
    const shuffled = {
      version: { declaredVersion: '1.40', id: '63ef56df1a', effectiveDate: '2026-07-01' },
      sourceIri: 'http://purl.obolibrary.org/obo/doid',
      'skos:prefLabel': 'diabetes',
      sourceSystem: 'bioportal',
      '@id': DOID,
      'rdfs:label': 'diabetes mellitus',
      'skos:notation': 'DOID:9351',
    };
    const written = JsonTemplateInstanceWriter.writeValueNode(readJson(document(shuffled)).dataContainer.values.Disease) as Node;
    expect(JSON.stringify(written)).toBe(
      '{"@id":"http://purl.obolibrary.org/obo/DOID_9351","rdfs:label":"diabetes mellitus","skos:notation":"DOID:9351",' +
        '"skos:prefLabel":"diabetes","sourceSystem":"bioportal","sourceIri":"http://purl.obolibrary.org/obo/doid",' +
        '"version":{"id":"63ef56df1a","effectiveDate":"2026-07-01","declaredVersion":"1.40"}}',
    );
  });

  test('JSON → model → JSON is byte identical, and the strings stay strings', () => {
    const first = writeJson(readJson(document(term(), [ORCID, {}])));
    expect(first).toContain(
      [
        '  "Disease": {',
        '    "@id": "http://purl.obolibrary.org/obo/DOID_9351",',
        '    "rdfs:label": "diabetes mellitus",',
        '    "skos:notation": "DOID:9351",',
        '    "sourceSystem": "bioportal",',
        '    "sourceIri": "http://purl.obolibrary.org/obo/doid",',
        '    "version": {',
        '      "id": "63ef56df1a",',
        '      "effectiveDate": "2026-07-01",',
        '      "declaredVersion": "1.40"',
        '    }',
        '  },',
      ].join('\n'),
    );
    const second = writeJson(CedarReaders.json().getStrict().getTemplateInstanceReader().readFromString(first).instance);
    expect(second).toBe(first);
  });

  test('an instance without provenance is written as before', () => {
    const plain = { '@id': DOID, 'rdfs:label': 'diabetes mellitus' };
    const written = JSON.parse(writeJson(readJson(document(plain, [{ '@id': ORCID['@id'] }])))) as Node;
    expect(written.Disease).toEqual(plain);
    expect(written.Authors).toEqual([{ '@id': ORCID['@id'] }]);
  });

  test('the February 2024 writer writes provenance too, since it is the value the user picked', () => {
    const instance = JsonTemplateInstanceReader.getFebruary2024().readFromObject(document(term()) as JsonNode).instance;
    const written = CedarWriters.json().getFebruary2024().getTemplateInstanceWriter().getAsJsonNode(instance) as Node;
    expect(written.Disease).toEqual(term());
  });

  test.each([
    // Without an @id the keys are no value keys, so the object reads as an element without its @context.
    ['a key on a value without an @id', { 'rdfs:label': 'x', sourceSystem: 'bioportal' }, /must carry @context/],
    ['a key on a value with a null @id', { '@id': null, sourceSystem: 'bioportal' }, /holds an @id/],
    ['a key on a literal value', { '@value': 'x', sourceSystem: 'bioportal' }, /must carry @context/],
    ['a null sourceSystem', { ...term(), sourceSystem: null }, /nonempty string at \/Disease\/sourceSystem/],
    ['a numeric sourceSystem', { ...term(), sourceSystem: 7 }, /nonempty string/],
    ['an empty sourceSystem', { ...term(), sourceSystem: '' }, /nonempty string/],
    ['an empty sourceIri', { ...term(), sourceIri: '' }, /nonempty string/],
    ['a sourceIri that is not an IRI', { ...term(), sourceIri: 'not an iri' }, /Invalid URI\/IRI/],
    ['a version that is a string', { ...term(), version: 'latest' }, /A version must be a mapping at \/Disease\/version/],
    ['a null version', { ...term(), version: null }, /must be a mapping/],
    ['a version without an id', { ...term(), version: { effectiveDate: '2026-07-01' } }, /nonempty string at \/Disease\/version\/id/],
    ['an empty version id', { ...term(), version: { id: '' } }, /nonempty string/],
    ['a blank version id', { ...term(), version: { id: '   ' } }, /must not be blank/],
    [
      'a numeric effectiveDate',
      { ...term(), version: { id: 'a', effectiveDate: 20260701 } },
      /string at \/Disease\/version\/effectiveDate/,
    ],
    ['a null declaredVersion', { ...term(), version: { id: 'a', declaredVersion: null } }, /string at \/Disease\/version\/declaredVersion/],
    ['an unknown version key', { ...term(), version: { id: 'a', released: '2026-07-01' } }, /Unexpected key "released"/],
  ])('both readers refuse %s', (_name, value, message) => {
    for (const reader of [JsonTemplateInstanceReader.getStrict(), JsonTemplateInstanceReader.getFebruary2024()]) {
      expect(() => reader.readFromObject(document(value) as JsonNode)).toThrow(message);
    }
  });

  test('a value read on its own refuses provenance without an @id', () => {
    expect(() => JsonTemplateInstanceReader.readValueNode({ '@value': 'x', sourceSystem: 'bioportal' })).toThrow(/holds an @id/);
    expect(TermProvenances.of(JsonTemplateInstanceReader.readValueNode(term() as JsonNode))).toEqual(PROVENANCE);
  });

  test('empty labels in a version are read and written back, as for a constraint version', () => {
    const value = { ...term(), version: { id: 'a', effectiveDate: '', declaredVersion: '' } };
    expect((JSON.parse(writeJson(readJson(document(value)))) as Node).Disease).toEqual(value);
  });

  test('a child may still be named like a provenance key', () => {
    const element = {
      '@context': { version: 'https://schema.metadatacenter.org/properties/version', sourceSystem: 'https://example.org/s' },
      '@id': 'https://repo.metadatacenter.org/template-element-instances/1',
      version: { '@value': '2.0' },
      sourceSystem: { '@id': DOID, sourceSystem: 'bioportal' },
    };
    const source: Node = { ...document({}), Release: element };
    (source['@context'] as Node).Release = 'https://schema.metadatacenter.org/properties/release';
    const written = JSON.parse(writeJson(readJson(source))) as Node;
    expect((written.Release as Node).version).toEqual({ '@value': '2.0' });
    expect((written.Release as Node).sourceSystem).toEqual({ '@id': DOID, sourceSystem: 'bioportal' });
  });

  test('provenance keys mark a value only beside an @id', () => {
    expect(JsonTemplateInstanceReader.isValueNode({ '@id': DOID, version: { id: 'a' } })).toBe(true);
    expect(JsonTemplateInstanceReader.isValueNode({ version: { id: 'a' } })).toBe(false);
    expect(JsonTemplateInstanceReader.isValueNode({ '@id': DOID, '@context': {}, version: { id: 'a' } })).toBe(false);
    // Outside an element, an object that is no value and carries no @context is an element missing it.
    expect(() => readJson(document({ version: { id: 'a' } }))).toThrow(/must carry @context/);
  });

  test('an occurrence of a repeated element never reads provenance keys as a value', () => {
    const occurrence = { '@context': {}, '@id': 'https://repo.metadatacenter.org/template-element-instances/1' };
    const source: Node = { ...document({}), Items: [occurrence, { '@id': DOID, sourceSystem: 'bioportal' }] };
    expect(() => readJson(source)).toThrow(/must carry @context/);
  });
});

describe('YAML', () => {
  test('YAML → model → YAML is byte identical in both forms, and the strings stay quoted', () => {
    const instance = readJson(document(term(), [ORCID]));
    for (const compact of [false, true]) {
      const first = writeYaml(instance, compact);
      expect(first).toContain(
        [
          '  Disease:',
          '    id: "http://purl.obolibrary.org/obo/DOID_9351"',
          '    label: "diabetes mellitus"',
          '    notation: "DOID:9351"',
          '    vocabulary:',
          '      system: "bioportal"',
          '      iri: "http://purl.obolibrary.org/obo/doid"',
          '      version:',
          '        id: "63ef56df1a"',
          '        effectiveDate: "2026-07-01"',
          '        declaredVersion: "1.40"',
          '  Authors:',
          '    - id: "https://orcid.org/0000-0002-1825-0097"',
          '      vocabulary:',
          '        system: "orcid"',
          '        iri: "https://orcid.org/"',
        ].join('\n'),
      );
      const read = readYaml(first, compact);
      expect(TermProvenances.of(read.dataContainer.values.Disease)).toEqual(PROVENANCE);
      expect(writeYaml(read, compact)).toBe(first);
      // The value reads back to the same JSON value as the source.
      expect(JsonTemplateInstanceWriter.writeValueNode(read.dataContainer.values.Disease)).toEqual(term());
    }
  });

  test('writes the vocabulary after the language', () => {
    const value = { '@id': DOID, 'rdfs:label': 'diabetes', '@language': 'en', sourceSystem: 'bioportal' };
    const yaml = writeYaml(readJson(document(value)));
    expect(yaml).toContain('    label: "diabetes"\n    language: "en"\n    vocabulary:\n      system: "bioportal"\n');
  });

  function yamlInstance(value: string): string {
    return [
      'type: instance',
      'name: "Instance"',
      'isBasedOn: "https://repo.metadatacenter.org/templates/1"',
      'children:',
      '  Disease:',
      value,
    ].join('\n');
  }

  test('an unquoted date reads as the text it was written as', () => {
    const instance = readYaml(
      yamlInstance('    id: "http://purl.obolibrary.org/obo/DOID_9351"\n    vocabulary: {version: {id: abc, effectiveDate: 2026-07-01}}\n'),
    );
    expect((instance.dataContainer.values.Disease as InstanceDataLinkAtom).version).toEqual({ id: 'abc', effectiveDate: '2026-07-01' });
    expect(writeYaml(instance)).toContain('        effectiveDate: "2026-07-01"\n');
  });

  test.each([
    ['an unquoted decimal declaredVersion', 'id: "urn:x", vocabulary: {version: {id: a, declaredVersion: 1.40}}', /string/],
    ['an unquoted integer declaredVersion', 'id: "urn:x", vocabulary: {version: {id: a, declaredVersion: 2}}', /string/],
    ['a vocabulary on an answer without an id', 'label: x, vocabulary: {system: bioportal}', /holds an id/],
    ['a vocabulary on a literal value', 'value: x, vocabulary: {system: bioportal}', /holds an id/],
    ['a numeric system', 'id: "urn:x", vocabulary: {system: 7}', /nonempty string/],
    ['an empty system', 'id: "urn:x", vocabulary: {system: ""}', /nonempty string/],
    ['a null system', 'id: "urn:x", vocabulary: {system: null}', /./],
    ['an iri that is not an IRI', 'id: "urn:x", vocabulary: {iri: "not an iri"}', /Invalid URI\/IRI/],
    ['an empty iri', 'id: "urn:x", vocabulary: {iri: ""}', /nonempty string/],
    ['a version that is a string', 'id: "urn:x", vocabulary: {version: latest}', /must be a mapping/],
    ['a blank version id', 'id: "urn:x", vocabulary: {version: {id: " "}}', /must not be blank/],
    ['an unknown version key', 'id: "urn:x", vocabulary: {version: {id: a, released: x}}', /released/],
    ['a vocabulary key a definition alone has', 'id: "urn:x", vocabulary: {system: bioportal, acronym: DOID}', /acronym/],
    ['an empty vocabulary', 'id: "urn:x", vocabulary: {}', /empty mapping/],
    ['a null vocabulary', 'id: "urn:x", vocabulary: null', /./],
    ['a vocabulary that is no mapping', 'id: "urn:x", vocabulary: bioportal', /vocabulary mapping/],
    ['sourceSystem', 'id: "urn:x", sourceSystem: bioportal', /sourceSystem/],
    ['sourceIri', 'id: "urn:x", sourceIri: "urn:v"', /sourceIri/],
    ['sourceVersion', 'id: "urn:x", sourceVersion: {id: a}', /sourceVersion/],
  ])('the reader refuses %s', (_name, value, message) => {
    expect(() => readYaml(yamlInstance(`    {${value}}`))).toThrow(message);
  });

  test('asks every non-Boolean value for its vocabulary, and a vocabulary and its version for their keys', () => {
    const source = YamlKeyTracking.track(
      YamlSourcePolicy.parse(
        yamlInstance('    id: "urn:x"\n    vocabulary:\n      version:\n        id: "a"\n') +
          '  Done:\n    datatype: "xsd:boolean"\n    value: true\n  Note:\n    value: "x"\n',
      ),
    );
    CedarReaders.yaml().getStrict().getTemplateInstanceReader().readFromObject(source);
    const asked = YamlKeyTracking.askedKeys(source);
    for (const pointer of ['/children/Disease', '/children/Note']) {
      expect(asked[pointer]).toEqual(expect.arrayContaining(['language', 'vocabulary']));
    }
    expect(asked['/children/Done']).not.toContain('vocabulary');
    expect(asked['/children/Disease/vocabulary']).toEqual(['iri', 'system', 'version']);
    expect(asked['/children/Disease/vocabulary/version']).toEqual(['declaredVersion', 'effectiveDate', 'id']);
  });
});

describe('field schemas', () => {
  const storedTemplate = (fieldResource: string): Node => {
    const resources = join(__dirname, '..', '..', '..', '..', '..', 'resources', 'term-provenance');
    const template = JSON.parse(readFileSync(join(resources, 'single-field-template.json'), 'utf8')) as Node;
    (template.properties as Node)['Study Name'] = JSON.parse(readFileSync(join(resources, fieldResource), 'utf8'));
    return template;
  };

  const IRI_FIELDS = [
    ['link', CedarBuilders.linkFieldBuilder()],
    ['ext-ror', CedarBuilders.extRorFieldBuilder()],
    ['ext-orcid', CedarBuilders.extOrcidFieldBuilder()],
    ['ext-pfas', CedarBuilders.extPfasFieldBuilder()],
    ['ext-pubmed', CedarBuilders.extPubmedFieldBuilder()],
    ['ext-rrid', CedarBuilders.extRridFieldBuilder()],
    ['ext-nih-grant-id', CedarBuilders.extNihGrantIdFieldBuilder()],
    ['ext-doi', CedarBuilders.extDoiFieldBuilder()],
  ] as const;

  test.each(IRI_FIELDS)('a newly rendered %s field declares provenance after skos:notation', (_type, builder) => {
    const field = builder.withSchemaName('Field').withSchemaDescription('Help').withTitle('Field').withDescription('Field').build();
    const schema = CedarJsonWriters.getStrict().getFieldWriterForField(field).getAsJsonNode(field) as Node;
    const properties = schema.properties as Node;
    expect(Object.keys(properties)).toEqual(['@type', '@id', 'rdfs:label', 'skos:notation', 'sourceSystem', 'sourceIri', 'version']);
    expect(JSON.stringify(properties.sourceSystem)).toBe('{"type":"string","minLength":1}');
    expect(JSON.stringify(properties.sourceIri)).toBe('{"type":"string","format":"uri","minLength":1}');
    expect(JSON.stringify(properties.version)).toBe(
      '{"type":"object","properties":{"id":{"type":"string","minLength":1},"effectiveDate":{"type":"string"},' +
        '"declaredVersion":{"type":"string"}},"required":["id"],"additionalProperties":false}',
    );
    expect(schema.required).toBeUndefined();
    expect(SchemaArtifactValidator.validate(schema).isValid).toBe(true);
  });

  test('a controlled-term field declares provenance; a literal field and the February 2024 form do not', () => {
    const template = JsonTemplateReader.getFebruary2024().readFromObject(storedTemplate('controlled-text-field.json') as JsonNode).template;
    const strict = CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(template) as Node;
    const strictField = (strict.properties as Node)['Study Name'] as Node;
    expect(Object.keys(strictField.properties as Node).slice(-4)).toEqual(['skos:notation', 'sourceSystem', 'sourceIri', 'version']);
    expect(SchemaArtifactValidator.validate(strict).isValid).toBe(true);

    const legacy = CedarWriters.json().getFebruary2024().getTemplateWriter().getAsJsonNode(template) as Node;
    expect(Object.keys(((legacy.properties as Node)['Study Name'] as Node).properties as Node)).not.toContain('sourceSystem');

    const literal = JsonTemplateReader.getFebruary2024().readFromObject(storedTemplate('text-field.json') as JsonNode).template;
    const literalField = ((CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(literal) as Node).properties as Node)[
      'Study Name'
    ] as Node;
    expect(Object.keys(literalField.properties as Node)).not.toContain('sourceSystem');
  });

  test('the template readers read templates with and without the declarations', () => {
    const legacy = storedTemplate('controlled-text-field.json');
    const read = JsonTemplateReader.getStrict().readFromObject(legacy as JsonNode);
    const declaring = CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(read.template) as Node;
    for (const source of [legacy, declaring]) {
      const result = JsonTemplateReader.getStrict().readFromObject(source as JsonNode);
      expect(result.parsingResult.getBlueprintComparisonErrorCount()).toBe(
        JsonTemplateReader.getStrict()
          .readFromObject(legacy as JsonNode)
          .parsingResult.getBlueprintComparisonErrorCount(),
      );
    }
    const yaml = CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(read.template);
    const fromYaml = CedarReaders.yaml().getStrict().getTemplateReader().readFromString(yaml).template;
    const field = (node: Node): unknown => ((node.properties as Node)['Study Name'] as Node).properties;
    expect(field(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(fromYaml) as Node)).toEqual(field(declaring));
  });
});
