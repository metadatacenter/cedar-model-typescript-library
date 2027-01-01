import { CedarBuilders, CedarReaders, ReservedNames } from '../src';

describe('ReservedNames', () => {
  test.each([
    '@id',
    '@anything',
    'schema:name',
    'schema:isBasedOn',
    'pav:derivedFrom',
    'oslc:modifiedBy',
    'rdfs:label',
    'skos:altLabel',
    '_annotations',
    '__proto__',
    'constructor',
    'prototype',
  ])('reserves %s for every child and attribute', (name) => {
    expect(ReservedNames.isReservedName(name)).toBe(true);
  });

  test.each(['type', 'name', 'children', 'Channel type', 'label'])('leaves %s to ordinary children', (name) => {
    expect(ReservedNames.isReservedName(name)).toBe(false);
  });

  test('reserves the keys of an answer or an element occurrence for an attribute alone', () => {
    const keys = ['value', 'id', 'label', 'notation', 'prefLabel', 'language', 'datatype', 'instanceType'];
    keys.push('sourceSystem', 'sourceIri', 'sourceVersion', 'type', 'children', 'annotations');
    expect([...ReservedNames.CHILD_INSTANCE_YAML_KEYS].sort()).toEqual([...keys].sort());
    for (const name of keys) {
      expect(ReservedNames.isReservedAttributeName(name)).toBe(true);
      expect(ReservedNames.isReservedName(name)).toBe(false);
    }
    expect(ReservedNames.isReservedAttributeName('schema:name')).toBe(true);
    for (const name of ['name', 'Language', 'Channel type', 'isBasedOn']) {
      expect(ReservedNames.isReservedAttributeName(name)).toBe(false);
    }
  });
});

describe('reserved child names in the schema model', () => {
  const attributeValue = (name: string) => {
    const field = CedarBuilders.attributeValueFieldBuilder().withSchemaName(name).build();
    return [field, field.createDeploymentBuilder(name).build()] as const;
  };

  test.each(['type', 'name', 'children', 'value', 'isBasedOn'])('an attribute-value field may be named %s', (name) => {
    for (const builder of [CedarBuilders.templateBuilder(), CedarBuilders.templateElementBuilder()]) {
      expect(() => builder.addChild(...attributeValue(name)).build()).not.toThrow();
    }
  });

  test.each(['constructor', 'schema:name'])('a template refuses an attribute-value field named %s', (name) => {
    expect(() =>
      CedarBuilders.templateBuilder()
        .addChild(...attributeValue(name))
        .build(),
    ).toThrow('reserved for CEDAR instance metadata');
  });

  test('an ordinary field may take a YAML key name', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('type').build();
    expect(() => CedarBuilders.templateBuilder().addChild(field, field.createDeploymentBuilder('type').build()).build()).not.toThrow();
  });

  test('no child may take a reserved name', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('constructor').build();
    expect(() => CedarBuilders.templateBuilder().addChild(field, field.createDeploymentBuilder('constructor').build()).build()).toThrow(
      'reserved for CEDAR instance metadata',
    );
  });
});

describe('attribute-value fields and attributes in JSON instances', () => {
  const successful = (children: object) =>
    CedarReaders.json()
      .getStrict()
      .getTemplateInstanceReader()
      .readFromObject({ 'schema:name': 'Example', 'schema:isBasedOn': 'https://example.org/t', ...children } as never)
      .parsingResult.wasSuccessful();
  const element = (children: object) => ({ Element: { '@context': {}, '@id': 'https://example.org/e', ...children } });

  test.each(['type', 'annotations', 'isBasedOn'])('a group may be named %s and an attribute may not take an answer key', (name) => {
    const group = { [name]: ['given'], given: { '@value': 'x' } };
    expect([successful(group), successful(element(group))]).toEqual([true, true]);
    const attribute = { Extra: [name], [name]: { '@value': 'x' } };
    const allowed = name === 'isBasedOn';
    expect([successful(attribute), successful(element(attribute))]).toEqual([allowed, allowed]);
  });
});
