import {
  AnnotationAtId,
  AnnotationAtValue,
  Annotations,
  BiboStatus,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  IdentifierPolicy,
  InstanceInflater,
  InstanceValidator,
  JsonNode,
  ModelDrafts,
  ValueConstraintDatatype,
} from '../src';
import { SchemaArtifactValidator } from '../src/schema';
import { assertAnnotationKey } from '../src/org/metadatacenter/model/cedar/annotation/Annotation';
import { JsonTemplateInstanceContent } from '../src/org/metadatacenter/model/cedar/util/serialization/JsonTemplateInstanceContent';

/**
 * An annotation states a property of the node that holds it, so its key is an absolute IRI. JSON-LD
 * reads the `_annotations` object as the node's own properties only where the node's `@context` maps
 * `_annotations` to `@nest`. Every writer states that term wherever it writes annotations, and the
 * validators refuse a stored document that carries annotations without it.
 */

type Node = Record<string, any>;

const DOI = 'https://datacite.com/doi';
const COMMENT = 'http://www.w3.org/2000/01/rdf-schema#comment';
const NEST_FINDING = '@context must map _annotations to @nest when _annotations is present.';
const KEY_FINDING = 'An annotation key must be an absolute IRI.';
const CONTEXT_VERBATIM = JsonTemplateInstanceContent.CONTEXT_VERBATIM as Node;

const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();

function annotations(): Annotations {
  const all = ModelDrafts.create(() => new Annotations());
  all.add(new AnnotationAtId(DOI, 'https://doi.org/10.1234/example'));
  all.add(new AnnotationAtValue(COMMENT, 'A comment'));
  return all;
}

const ANNOTATIONS_JSON = {
  [DOI]: { '@id': 'https://doi.org/10.1234/example' },
  [COMMENT]: { '@value': 'A comment' },
};

const findingsOf = (json: unknown) => SchemaArtifactValidator.validate(json).findings.map((f) => [f.code, f.path, f.message]);

describe('an annotation key', () => {
  test('does not change general identifiers', () => {
    expect(IdentifierPolicy.isValid('ex:note')).toBe(true);
  });

  test.each([
    DOI,
    COMMENT,
    'urn:note',
    'URN:isbn:42',
    'custom:/note',
    'mailto:user@example.org',
    'did:example:123',
    'doi:10.1234/abc',
    'tag:example.org,2026:key',
    'tel:+123',
    'data:,x',
    'ftp://example.org/n',
    'https://例え.org/名#語',
    'urn:example:note',
    'https://example.org/a:b/c',
    'https://example.org/\u00e9',
  ])('may be %j', (key) => {
    expect(() => assertAnnotationKey(key, `/_annotations/${key}`)).not.toThrow();
    expect(new AnnotationAtValue(key, 'v').getName()).toBe(key);
  });

  test.each([
    '',
    ' ',
    '_:b0',
    'rdfs:comment',
    'ex:note',
    'other:note',
    'https:note',
    'https:/note',
    'urn:',
    'https://example.org/%xy',
    'note',
    'terms/note',
    '#note',
    '//example.org/note',
    'https://example.org/a b',
    'a\nb',
    42,
    null,
  ])('may not be %j', (key) => {
    expect(() => assertAnnotationKey(key, '/_annotations/k')).toThrow('An annotation key must be an absolute IRI at /_annotations/k');
    if (typeof key === 'string') {
      expect(() => new AnnotationAtId(key, 'https://example.org/v')).toThrow(/absolute IRI/);
      expect(() => new AnnotationAtValue(key, 'v')).toThrow(/absolute IRI/);
    }
  });
});

/** What a YAML trip is asked to keep: each node's `@context` and annotations. YAML leaves the rest to defaults. */
const nesting = (json: Node): Node => ({
  context: json['@context'],
  annotations: json._annotations,
  child: json.properties?.Address === undefined ? undefined : nesting(json.properties.Address),
});

describe('schema artifacts', () => {
  const city = CedarBuilders.textFieldBuilder().withSchemaName('City').withDescription('The city').build();
  const element = (annotated: boolean) => {
    const built = CedarBuilders.templateElementBuilder()
      .withSchemaName('Address')
      .withDescription('An address')
      .addChild(city, city.createDeploymentBuilder('City').withIri('https://example.org/city').build())
      .build();
    return annotated ? built.withChanges({ annotations: annotations() }) : built;
  };
  const template = (rootAnnotated: boolean, childAnnotated: boolean) => {
    const builder = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('A study');
    const child = element(childAnnotated);
    const built = builder.addChild(child, child.createDeploymentBuilder('Address').withIri('https://example.org/address').build()).build();
    return rootAnnotated ? built.withChanges({ annotations: annotations() }) : built;
  };
  const write = (artifact: ReturnType<typeof template>) => structuredClone(jsonWriters.getTemplateWriter().getAsJsonNode(artifact)) as Node;

  test('a template writes the term last in @context where it has annotations, and not otherwise', () => {
    const json = write(template(true, false));
    expect(json['@context']._annotations).toBe('@nest');
    expect(Object.keys(json['@context']).at(-1)).toBe('_annotations');
    expect(json._annotations).toEqual(ANNOTATIONS_JSON);
    expect(json.properties.Address['@context']).not.toHaveProperty('_annotations');
    expect(findingsOf(json)).toEqual([]);

    const plain = write(template(false, false));
    expect(plain['@context']).not.toHaveProperty('_annotations');
    expect(plain).not.toHaveProperty('_annotations');
    expect(findingsOf(plain)).toEqual([]);
  });

  test('the term drops when annotations are removed and does not leak into YAML', () => {
    const json = write(template(true, false));
    expect(Object.keys(json['@context']).at(-1)).toBe('_annotations');
    const read = jsonReaders.getTemplateReader().readFromObject(json as JsonNode).template;
    expect(write(read)).toEqual(json);
    // Without the annotations the term goes, so the reader held it nowhere else.
    const stripped = write(read.withChanges({ annotations: null }));
    expect(stripped['@context']).not.toHaveProperty('_annotations');
    const yaml = yamlWriters.getTemplateWriter().getAsYamlString(read);
    expect(yaml).not.toContain('@nest');
    expect(yaml).not.toMatch(/^\s+_annotations:/m);
    expect(nesting(write(yamlReaders.getTemplateReader().readFromString(yaml).template))).toEqual(nesting(json));
  });

  test("a nested element's annotations are nested by the element's own @context", () => {
    const json = write(template(false, true));
    expect(json['@context']).not.toHaveProperty('_annotations');
    const nested = json.properties.Address;
    expect(nested._annotations).toEqual(ANNOTATIONS_JSON);
    expect(Object.keys(nested['@context']).at(-1)).toBe('_annotations');
    expect(nested['@context']._annotations).toBe('@nest');
    expect(findingsOf(json)).toEqual([]);
  });

  test('round-trips through JSON and YAML with the term stated once', () => {
    const json = write(template(true, true));
    const fromJson = jsonReaders.getTemplateReader().readFromObject(json as JsonNode).template;
    expect(write(fromJson)).toEqual(json);
    expect(JSON.stringify(write(fromJson))).toBe(JSON.stringify(json));
    const fromYaml = yamlReaders.getTemplateReader().readFromString(yamlWriters.getTemplateWriter().getAsYamlString(fromJson)).template;
    expect(JSON.stringify(nesting(write(fromYaml)))).toBe(JSON.stringify(nesting(json)));
    expect(fromYaml.annotations?.getSize()).toBe(2);
    // A second trip changes nothing.
    const again = yamlReaders.getTemplateReader().readFromString(yamlWriters.getTemplateWriter().getAsYamlString(fromYaml)).template;
    expect(JSON.stringify(write(again))).toBe(JSON.stringify(write(fromYaml)));
  });

  test('an element, a field, a static field and a value constraint write the term last in @context', () => {
    const elementJson = jsonWriters.getTemplateElementWriter().getAsJsonNode(element(true)) as Node;
    const field = CedarBuilders.textFieldBuilder()
      .withSchemaName('Name')
      .withDescription('A name')
      .build()
      .withChanges({ annotations: annotations() });
    const fieldJson = jsonWriters.getFieldWriterForField(field).getAsJsonNode(field) as Node;
    const image = CedarBuilders.imageFieldBuilder()
      .withSchemaName('Picture')
      .withDescription('A picture')
      .withContent('https://example.org/a.png')
      .build()
      .withChanges({ annotations: annotations() });
    const imageJson = jsonWriters.getFieldWriterForField(image).getAsJsonNode(image) as Node;
    const constraint = CedarBuilders.valueConstraintBuilder()
      .withAtId('https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001')
      .withSchemaName('Code')
      .withSchemaDescription('A code.')
      .withStatus(BiboStatus.DRAFT)
      .withVersion('0.0.1')
      .withDatatype(ValueConstraintDatatype.STRING)
      .withAnnotations(annotations())
      .build();
    const constraintJson = jsonWriters.getValueConstraintWriter().getAsJsonNode(constraint) as Node;
    for (const json of [elementJson, fieldJson, imageJson, constraintJson]) {
      expect(Object.keys(json['@context']).at(-1)).toBe('_annotations');
      expect(json['@context']._annotations).toBe('@nest');
      expect(json._annotations).toEqual(ANNOTATIONS_JSON);
      expect(findingsOf(json)).toEqual([]);
    }
    expect(
      jsonWriters
        .getTemplateElementWriter()
        .getAsJsonNode(jsonReaders.getTemplateElementReader().readFromObject(elementJson as JsonNode).element),
    ).toEqual(elementJson);
    expect(
      jsonWriters
        .getFieldWriterForField(field)
        .getAsJsonNode(jsonReaders.getTemplateFieldReader().readFromObject(fieldJson as JsonNode).field),
    ).toEqual(fieldJson);
    expect(
      jsonWriters
        .getFieldWriterForField(image)
        .getAsJsonNode(jsonReaders.getTemplateFieldReader().readFromObject(imageJson as JsonNode).field),
    ).toEqual(imageJson);
    const readConstraint = jsonReaders.getValueConstraintReader().readFromObject(constraintJson as JsonNode).valueConstraint;
    expect(jsonWriters.getValueConstraintWriter().getAsJsonNode(readConstraint)).toEqual(constraintJson);
    const yamlConstraint = yamlReaders
      .getValueConstraintReader()
      .readFromString(yamlWriters.getValueConstraintWriter().getAsYamlString(readConstraint));
    expect(nesting(jsonWriters.getValueConstraintWriter().getAsJsonNode(yamlConstraint.valueConstraint) as Node)).toEqual(
      nesting(constraintJson),
    );
  });

  test('both reader modes open legacy missing terms and reject conflicting mappings', () => {
    for (const reader of [jsonReaders, CedarReaders.json().getFebruary2024()]) {
      const source = write(template(true, true));
      delete source['@context']._annotations;
      delete source.properties.Address['@context']._annotations;
      const legacy = reader.getTemplateReader().readFromObject(source as JsonNode).template;
      expect(nesting(write(legacy))).toEqual(nesting(write(template(true, true))));
      source.properties.Address['@context']._annotations = '@id';
      expect(() => reader.getTemplateReader().readFromObject(source as JsonNode)).toThrow('/properties/Address/@context/_annotations');
      source.properties.Address['@context']._annotations = '@nest';
      source.properties.Address._annotations = { 'rdfs:comment': { '@value': 'text' } };
      expect(() => reader.getTemplateReader().readFromObject(source as JsonNode)).toThrow('/properties/Address/_annotations/rdfs:comment');
    }
  });

  test('the JSON readers refuse an annotation key that is not an absolute IRI', () => {
    const json = write(template(true, true));
    const bare = (node: Node) => {
      node._annotations = { note: { '@value': 'A note' } };
      return node;
    };
    expect(() => jsonReaders.getTemplateReader().readFromObject(bare(structuredClone(json)) as JsonNode)).toThrow(
      'An annotation key must be an absolute IRI at /_annotations/note',
    );
    const nested = structuredClone(json);
    bare(nested.properties.Address);
    expect(() => jsonReaders.getTemplateReader().readFromObject(nested as JsonNode)).toThrow(/An annotation key must be an absolute IRI/);
    const elementJson = structuredClone(jsonWriters.getTemplateElementWriter().getAsJsonNode(element(true))) as Node;
    expect(() => jsonReaders.getTemplateElementReader().readFromObject(bare(elementJson) as JsonNode)).toThrow(/absolute IRI/);
  });

  describe('SchemaArtifactValidator', () => {
    test.each([
      [{ '@id': 'relative' }, '/@id'],
      [{ '@id': 2 }, '/@id'],
      [{ '@value': 12 }, '/@value'],
      [{ '@value': null }, '/@value'],
      [{ '@id': 'urn:id', '@value': 'v' }, ''],
      [{ '@value': 'v', extra: 1 }, ''],
      [{}, ''],
      [null, ''],
      [[], ''],
      [false, ''],
    ] as const)('refuses a malformed body %j at its escaped pointer', (body, suffix) => {
      const source = write(template(true, true));
      const key = 'https://example.org/a~b';
      const pointer = '/_annotations/https:~1~1example.org~1a~0b' + suffix;
      source._annotations = { [key]: body };
      source.properties.Address._annotations = source._annotations;
      const paths = SchemaArtifactValidator.validate(source).findings.map((f) => f.path);
      expect(paths).toContain(pointer);
      expect(paths).toContain('/properties/Address' + pointer);
      for (const reader of [jsonReaders, CedarReaders.json().getFebruary2024()]) {
        expect(() => reader.getTemplateReader().readFromObject(source as JsonNode)).toThrow(pointer);
      }
    });

    test.each([null, 5, []] as unknown[])('refuses the malformed annotation block %j', (block) => {
      const source = write(template(true, false));
      source._annotations = block;
      expect(SchemaArtifactValidator.validate(source).findings.map((f) => f.path)).toContain('/_annotations');
      expect(() => jsonReaders.getTemplateReader().readFromObject(source as JsonNode)).toThrow('/_annotations');
    });

    test('checks a child named properties, including items and static fields', () => {
      const image = CedarBuilders.imageFieldBuilder().withSchemaName('Picture').withContent('https://example.org/p.png').build();
      for (const field of [city, image]) {
        for (const wrapper of ['', '/items']) {
          const source = write(template(true, true));
          const child = structuredClone(jsonWriters.getFieldWriterForField(field).getAsJsonNode(field)) as Node;
          child._annotations = { 'ex:note': { '@value': 'v' } };
          source.properties.Address.properties.properties = wrapper ? { type: 'array', items: child } : child;
          const path = '/properties/Address/properties/properties' + wrapper;
          const findings = findingsOf(source);
          expect(findings).toContainEqual(['valueShape', path + '/_annotations/ex:note', KEY_FINDING]);
          expect(findings).toContainEqual(['valueShape', path + '/@context/_annotations', NEST_FINDING]);
        }
      }
    });

    test('refuses annotations without the term, at the root and in a nested element', () => {
      const root = write(template(true, false));
      delete root['@context']._annotations;
      expect(findingsOf(root)).toContainEqual(['valueShape', '/@context/_annotations', NEST_FINDING]);

      const nested = write(template(false, true));
      delete nested.properties.Address['@context']._annotations;
      expect(findingsOf(nested)).toContainEqual(['valueShape', '/properties/Address/@context/_annotations', NEST_FINDING]);
    });

    test('refuses a bare key wherever it stands, and names it', () => {
      const root = write(template(true, true));
      root._annotations = { note: { '@value': 'A note' } };
      root.properties.Address._annotations = { 'terms/note': { '@value': 'A note' } };
      const findings = findingsOf(root);
      expect(findings).toContainEqual(['valueShape', '/_annotations/note', KEY_FINDING]);
      expect(findings).toContainEqual(['valueShape', '/properties/Address/_annotations/terms~1note', KEY_FINDING]);
      expect(SchemaArtifactValidator.validate(root).canSave).toBe(false);
    });

    test('asks nothing of empty annotations, or of the declaration of _annotations among the properties', () => {
      const json = write(template(false, false));
      json._annotations = {};
      expect(findingsOf(json)).toEqual([]);
      // The template declares the instance's `_annotations` under its properties; that is JSON Schema, not annotations.
      expect(json.properties._annotations).toBeDefined();
      expect(SchemaArtifactValidator.structure(json).canSave).toBe(true);
    });
  });
});

describe('template instances', () => {
  const TEMPLATE_ID = 'https://repo.metadatacenter.org/templates/00000000-0000-4000-8000-000000000001';
  const title = CedarBuilders.textFieldBuilder().withSchemaName('Title').build();
  const city = CedarBuilders.textFieldBuilder().withSchemaName('City').build();
  const address = CedarBuilders.templateElementBuilder()
    .withSchemaName('Address')
    .addChild(city, city.createDeploymentBuilder('City').withIri('https://example.org/city').build())
    .build();
  const template = CedarBuilders.templateBuilder()
    .withAtId(TEMPLATE_ID)
    .withSchemaName('Study')
    .addChild(title, title.createDeploymentBuilder('Title').withIri('https://example.org/title').build())
    .addChild(address, address.createDeploymentBuilder('Address').withIri('https://example.org/address').build())
    .build();
  const storedTemplate = jsonWriters.getTemplateWriter().getAsJsonNode(template);

  const ABSENT = Symbol('absent');
  const document = (annotated: boolean, nest: unknown = annotated ? '@nest' : ABSENT): Node => {
    const context: Node = { ...CONTEXT_VERBATIM };
    if (nest !== ABSENT) context._annotations = nest;
    Object.assign(context, { Title: 'https://example.org/title', Address: 'https://example.org/address' });
    return {
      '@context': context,
      '@id': 'https://repo.metadatacenter.org/template-instances/00000000-0000-4000-8000-000000000002',
      'schema:isBasedOn': TEMPLATE_ID,
      'schema:name': 'Study instance',
      'schema:description': '',
      Title: { '@value': 'A title' },
      Address: {
        '@context': { City: 'https://example.org/city' },
        '@id': 'https://repo.metadatacenter.org/template-element-instances/00000000-0000-4000-8000-000000000003',
        City: { '@value': 'Palo Alto' },
      },
      ...(annotated ? { _annotations: ANNOTATIONS_JSON } : {}),
    };
  };
  const instanceWriter = jsonWriters.getTemplateInstanceWriter();
  const read = (source: Node) => jsonReaders.getTemplateInstanceReader().readFromObject(source as JsonNode).instance;
  const write = (instance: ReturnType<typeof read>) => structuredClone(instanceWriter.getAsJsonNode(instance)) as Node;
  const canSave = (source: Node, options = {}) => InstanceValidator.validateReport(read(source), template, storedTemplate, options).canSave;

  test('the writer states the term right after skos:notation, before the property IRIs', () => {
    const json = write(read(document(true)));
    const keys = Object.keys(json['@context']);
    expect(keys.indexOf('_annotations')).toBe(keys.indexOf('skos:notation') + 1);
    expect(keys.slice(keys.indexOf('_annotations'))).toEqual(['_annotations', 'Title', 'Address']);
    expect(json._annotations).toEqual(ANNOTATIONS_JSON);
    // The string form keeps the same order.
    const parsed = JSON.parse(instanceWriter.getAsJsonString(read(document(true))));
    expect(Object.keys(parsed['@context'])).toEqual(keys);
  });

  test('the reader keeps the term out of the property IRIs, and a round trip states it once', () => {
    const instance = read(document(true));
    expect(instance.dataContainer.iris).not.toHaveProperty('_annotations');
    const json = write(instance);
    expect(JSON.stringify(write(read(json)))).toBe(JSON.stringify(json));
    expect(json['@context']).toEqual(document(true)['@context']);
    expect(json._annotations).toEqual(ANNOTATIONS_JSON);
  });

  test('an instance without annotations states no term, even where its source did', () => {
    expect(write(read(document(false)))['@context']).not.toHaveProperty('_annotations');
    const stated = read(document(false, '@nest'));
    expect(stated.dataContainer.iris).not.toHaveProperty('_annotations');
    expect(write(stated)['@context']).not.toHaveProperty('_annotations');
  });

  test('round-trips through YAML, which carries no term, back to the nested JSON', () => {
    const instance = read(document(true));
    const yaml = yamlWriters.getTemplateInstanceWriter().getAsYamlString(instance);
    expect(yaml).not.toContain('@nest');
    const restored = yamlReaders.getTemplateInstanceReader().readFromString(yaml).instance;
    expect(restored.dataContainer.iris).not.toHaveProperty('_annotations');
    const json = write(restored);
    expect(json['@context']._annotations).toBe('@nest');
    expect(json._annotations).toEqual(ANNOTATIONS_JSON);
  });

  test('the inflater carries no term into the property IRIs, so the completed instance states it once', () => {
    const inflated = InstanceInflater.inflated(read(document(true)), template, 'empty');
    expect(inflated.dataContainer.iris).not.toHaveProperty('_annotations');
    const keys = Object.keys(write(inflated)['@context']);
    expect(keys.filter((key) => key === '_annotations')).toHaveLength(1);
    expect(keys.indexOf('_annotations')).toBe(keys.indexOf('skos:notation') + 1);
    expect(InstanceValidator.validateReport(inflated, template, storedTemplate).canSave).toBe(true);
  });

  test('the validator holds a stored instance to the term, and passes the written form', () => {
    expect(canSave(document(true))).toBe(true);
    expect(canSave(document(false))).toBe(true);
    const unnested = document(true, ABSENT);
    const findings = InstanceValidator.validateReport(read(unnested), template, storedTemplate).findings.map((f) => [
      f.code,
      f.path,
      f.message,
    ]);
    expect(findings).toEqual([['valueShape', '/@context/_annotations', NEST_FINDING]]);
    expect(canSave(unnested, { asWritten: true })).toBe(true);
    // What the writer writes for it is the nested document.
    expect(JSON.stringify(write(read(unnested)))).toBe(JSON.stringify(write(read(document(true)))));
  });

  test.each(['ex:note', 'rdfs:comment', '_:b0'])('refuses %s in either serialization', (name) => {
    expect(() => read({ ...document(true), _annotations: { [name]: { '@value': 'v' } } })).toThrow(/absolute IRI/);
    const yaml = yamlWriters
      .getTemplateInstanceWriter()
      .getAsYamlString(read(document(true)))
      .replace(COMMENT, name);
    expect(() => yamlReaders.getTemplateInstanceReader().readFromString(yaml)).toThrow(/absolute IRI/);
  });

  test('checks element occurrence annotations at their own path, separately from the written form', () => {
    const source = document(false);
    source.Address._annotations = { 'ex:note': { '@value': 'v' } };
    expect(() => read(source)).toThrow('/Address/_annotations/ex:note');
    source.Address._annotations = { 'urn:note': { '@value': 'v', '@id': 'urn:id' } };
    expect(() => read(source)).toThrow('/Address/_annotations/urn:note');
    source.Address._annotations = { 'urn:note': { '@value': 'v' } };
    const report = InstanceValidator.validateReport(read(source), template, storedTemplate);
    expect(report.findings.map((f) => f.path)).toContain('/Address/@context/_annotations');
    expect(report.canSave).toBe(false);
    const written = write(read(source));
    expect(written.Address._annotations).toEqual(source.Address._annotations);
    expect(written.Address['@context']._annotations).toBe('@nest');
    const text = instanceWriter.getAsJsonString(read(source));
    expect(Object.keys(JSON.parse(text).Address['@context'])).toEqual(['_annotations', 'City']);
    expect(canSave(written)).toBe(true);
    expect(canSave(source, { asWritten: true })).toBe(true);
    for (const compact of [false, true]) {
      const yaml = yamlWriters.getTemplateInstanceWriter().getAsYamlString(read(source), compact);
      expect(yaml).not.toContain('@nest');
      const restored = yamlReaders.getTemplateInstanceReader().readFromString(yaml).instance;
      expect(write(restored).Address._annotations).toEqual(source.Address._annotations);
    }
  });

  test('a stored schema cannot hide a populated child or redefine a standard term', () => {
    const record = read(document(false));
    const accepts = (schema: Node) => InstanceValidator.validateReport(record, template, schema, { verbatim: true }).canSave;
    const schema: Node = structuredClone(storedTemplate);
    expect(InstanceValidator.validateReport(record, template, schema).canSave).toBe(true);
    schema._ui.order = ['Address'];
    expect(InstanceValidator.validateReport(record, template, schema).canSave).toBe(false);
    schema._ui.order = ['Title', 'Address'];
    schema.properties['@context'].properties['schema:name'].properties['@type'].pattern = '^other$';
    expect(InstanceValidator.validateReport(record, template, schema).canSave).toBe(false);
    expect(accepts(schema)).toBe(false);
  });

  test('full and compact YAML preserve occurrence annotations and validate the restored record', () => {
    const source = document(true);
    source.Address._annotations = { 'urn:note': { '@value': 'local' } };
    source.Address['@context']._annotations = '@nest';
    for (const compact of [false, true]) {
      const yaml = yamlWriters.getTemplateInstanceWriter().getAsYamlString(read(source), compact);
      expect(yaml).not.toContain('_annotations:');
      expect(yaml).toMatch(/^ {4}annotations:/m);
      expect(yaml.indexOf('    annotations:')).toBeLessThan(yaml.indexOf('    children:'));
      const reader = compact ? CedarReaders.yaml().getStrictForCompact() : yamlReaders;
      const restored = reader.getTemplateInstanceReader().readFromString(yaml).instance;
      expect(InstanceValidator.validateReport(restored, template, storedTemplate, { asWritten: true }).canSave).toBe(true);
      const json = write(restored);
      expect(json.Address._annotations).toEqual(source.Address._annotations);
      expect(json.Address['@context']._annotations).toBe('@nest');
      expect(json._annotations).toEqual(source._annotations);
      expect(() =>
        reader.getTemplateInstanceReader().readFromString(yaml.replace('value: "A title"', 'value: "A title"\n    language: null')),
      ).toThrow();
    }
  });

  test('standalone element instances use annotations in full and compact YAML', () => {
    const source = {
      '@context': { _annotations: '@nest', City: 'https://example.org/city', Color: 'urn:color' },
      '@id': 'https://repo.metadatacenter.org/template-element-instances/el',
      _annotations: { 'urn:note': { '@value': 'local' } },
      City: { '@value': 'Stanford' },
      Extra: ['Color'],
      Color: { '@value': 'red' },
    };
    const instance = jsonReaders.getElementInstanceReader().readFromObject(source).instance;
    for (const compact of [false, true]) {
      const yaml = yamlWriters.getElementInstanceWriter().getAsYamlString(instance, compact);
      expect(yaml).not.toContain('_annotations:');
      expect(yaml).toMatch(/^annotations:/m);
      expect(yaml.indexOf('\nExtra:')).toBeLessThan(yaml.indexOf('\nannotations:'));
      const restored = yamlReaders.getElementInstanceReader().readFromString(yaml).instance;
      const json = jsonWriters.getElementInstanceWriter().getAsJsonNode(restored) as Node;
      expect(json._annotations).toEqual(source._annotations);
      expect(json['@context']._annotations).toBe('@nest');
    }
  });

  test('omits an empty block and its term as written', () => {
    const source = { ...document(false), _annotations: {} };
    expect(canSave(source)).toBe(true);
    expect(canSave(source, { asWritten: true })).toBe(true);
    const json = write(read(source));
    expect(json).not.toHaveProperty('_annotations');
    expect(json['@context']).not.toHaveProperty('_annotations');
  });

  test('the JSON and YAML readers refuse an annotation key that is not an absolute IRI', () => {
    const bare = { ...document(true), _annotations: { note: { '@value': 'A note' } } };
    expect(() => read(bare)).toThrow('An annotation key must be an absolute IRI at /_annotations/note');
    const yaml = yamlWriters
      .getTemplateInstanceWriter()
      .getAsYamlString(read(document(true)))
      .replace(`"${COMMENT}"`, 'note');
    expect(yaml).toMatch(/^ {2}note:/m);
    expect(() => yamlReaders.getTemplateInstanceReader().readFromString(yaml)).toThrow(/An annotation key must be an absolute IRI/);
  });
});
