import { ModelDrafts } from '../../../../../../src';
import {
  AttributeValueNamePolicy,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  InstanceDataAttributeValueField,
  InstanceDataAttributeValueFieldName,
  InstanceDataContainer,
  InstanceDataStringAtom,
  InstanceValidator,
  ReservedNames,
  TemplateInstanceBuilder,
} from '../../../../../../src';

const instanceWith = (container: InstanceDataContainer) =>
  new TemplateInstanceBuilder()
    .withSchemaName('Collisions')
    .withSchemaIsBasedOn('https://repo.metadatacenter.org/templates/collisions')
    .withDataContainer(container)
    .build();

const collidingContainer = (): InstanceDataContainer => {
  const container = ModelDrafts.create(() => new InstanceDataContainer());
  container.setValue('_title', new InstanceDataStringAtom('ordinary'));
  const attributes = ModelDrafts.create(() => new InstanceDataAttributeValueField('_attributes'));
  attributes.addValue('_title', new InstanceDataStringAtom('attribute'));
  container.setValue('_attributes', attributes);
  return container;
};

const jsonInstance = (values: object) => ({
  '@id': 'https://repo.metadatacenter.org/template-instances/collisions',
  '@context': {},
  'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/collisions',
  'schema:name': 'Collisions',
  'schema:description': '',
  ...values,
});

describe('Unicode attribute-name preservation', () => {
  test.each(['\u00a0', '\u2007', '\u202f', '\ufeff', 'é', 'e\u0301', '😀'])('preserves %j through built and read JSON/YAML', (name) => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue('_attributes', [new InstanceDataAttributeValueFieldName(name)]);
    container.setValue(name, new InstanceDataStringAtom('kept value'));
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
    const reader = CedarReaders.json().getStrict().getTemplateInstanceReader();
    for (const instance of [
      instanceWith(container),
      reader.readFromObject(
        jsonInstance({
          _attributes: [name],
          [name]: { '@value': 'kept value' },
        }) as never,
      ).instance,
    ]) {
      const json = writer.getAsJsonNode(instance);
      expect(json['_attributes']).toEqual([name]);
      expect(json[name]).toEqual({ '@value': 'kept value' });
      const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instance);
      const roundtrip = CedarReaders.yaml().getStrict().getTemplateInstanceReader().readFromString(yaml).instance;
      const back = writer.getAsJsonNode(roundtrip);
      expect(back['_attributes']).toEqual([name]);
      expect(back[name]).toEqual({ '@value': 'kept value' });
    }
  });

  test.each(['\u001c', '\u001d', '\u001e', '\u001f', '\u2003'])('reports blank document names %j', (name) => {
    const result = CedarReaders.json()
      .getStrict()
      .getTemplateInstanceReader()
      .readFromObject(jsonInstance({ _attributes: [name], [name]: { '@value': 'kept value' } }) as never);
    expect(result.parsingResult.wasSuccessful()).toBe(false);
  });
});

describe('attribute-value name policy', () => {
  it('finds a collision with an ordinary sibling', () => {
    expect(AttributeValueNamePolicy.findConflicts(collidingContainer())).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'sibling', name: '_title', groupName: '_attributes' })]),
    );
  });

  it('finds reserved JSON-LD and CEDAR instance names', () => {
    for (const name of ['@context', '@anything', 'schema:name', 'pav:createdOn', '_annotations', '__proto__', 'constructor', 'prototype']) {
      expect(AttributeValueNamePolicy.isReserved(name)).toBe(true);
    }
  });

  it('finds the keys of an answer or an element occurrence in YAML', () => {
    for (const name of ReservedNames.CHILD_INSTANCE_YAML_KEYS) {
      expect(AttributeValueNamePolicy.isReserved(name)).toBe(true);
    }
    for (const name of ['name', 'Language', 'url']) expect(AttributeValueNamePolicy.isReserved(name)).toBe(false);
  });

  it('finds one attribute name used by two AV fields', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    for (const groupName of ['_first', '_second']) {
      const group = ModelDrafts.create(() => new InstanceDataAttributeValueField(groupName));
      group.addValue('shared', new InstanceDataStringAtom(groupName));
      container.setValue(groupName, group);
    }
    expect(AttributeValueNamePolicy.findConflicts(container)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'duplicate', name: 'shared', groupName: '_second' })]),
    );
  });

  it('checks nested containers independently', () => {
    const root = ModelDrafts.create(() => new InstanceDataContainer());
    root.setValue('_element', collidingContainer());
    expect(AttributeValueNamePolicy.findConflicts(root)).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: '_title', path: ['_element'] })]),
    );
  });

  it("leaves the conflicts of nested containers out of a container's own", () => {
    const root = ModelDrafts.create(() => collidingContainer());
    root.setValue('_element', collidingContainer());
    const all = AttributeValueNamePolicy.findConflicts(root);
    expect(all.map((conflict) => conflict.path)).toEqual([[], ['_element']]);
    expect(AttributeValueNamePolicy.findOwnConflicts(root)).toEqual([all[0]]);
  });
});

describe('assertValid says which conflict it refused, and where', () => {
  it('names a reserved attribute', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    const attributes = ModelDrafts.create(() => new InstanceDataAttributeValueField('_attributes'));
    attributes.values['@context'] = new InstanceDataStringAtom('reserved');
    container.setValue('_attributes', attributes);

    expect(() => AttributeValueNamePolicy.assertValid(container)).toThrow(
      /"@context" at \/_attributes\/@context is reserved for instance metadata/,
    );
  });

  it('names a collision with an ordinary sibling', () => {
    expect(() => AttributeValueNamePolicy.assertValid(collidingContainer())).toThrow(
      /"_title" at \/_attributes\/_title collides with another child in the same object/,
    );
  });

  it('names the other field an attribute is already used by', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    for (const groupName of ['_first', '_second']) {
      const group = ModelDrafts.create(() => new InstanceDataAttributeValueField(groupName));
      group.addValue('shared', new InstanceDataStringAtom(groupName));
      container.setValue(groupName, group);
    }

    expect(() => AttributeValueNamePolicy.assertValid(container)).toThrow(
      /"shared" at \/_second\/shared is also used by attribute-value field "_first"/,
    );
  });

  it('passes a container that holds no conflict', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    const attributes = ModelDrafts.create(() => new InstanceDataAttributeValueField('_attributes'));
    attributes.addValue('colour', new InstanceDataStringAtom('blue'));
    container.setValue('_attributes', attributes);

    expect(() => AttributeValueNamePolicy.assertValid(container)).not.toThrow();
  });
});

describe('writers fail before a collision can overwrite data', () => {
  it.each([
    ['JSON', () => CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instanceWith(collidingContainer()))],
    ['YAML', () => CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getYamlAsJsonNode(instanceWith(collidingContainer()))],
  ])('%s rejects the conflicting model', (_format, write) => {
    expect(write).toThrow(/_title.*collides/);
  });
});

describe('writers keep pending attribute rows out of artifacts', () => {
  it('omits an unnamed slot while retaining named attributes', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue('_attributes', [
      new InstanceDataAttributeValueFieldName(''),
      new InstanceDataAttributeValueFieldName('   '),
      new InstanceDataAttributeValueFieldName('colour'),
    ]);
    container.setValue('colour', new InstanceDataStringAtom('blue'));

    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instanceWith(container));

    expect(written._attributes).toEqual(['colour']);
    expect(written.colour).toEqual({ '@value': 'blue' });

    const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getYamlAsJsonNode(instanceWith(container));
    expect(yaml.children).toEqual({ _attributes: { colour: { value: 'blue' } } });
  });
});

describe('readers report names that cannot safely convert to JSON', () => {
  it('reports a reserved attribute name in JSON', () => {
    const result = CedarReaders.json()
      .getStrict()
      .getTemplateInstanceReader()
      .readFromObject(jsonInstance({ _attributes: ['@context'] }) as never);
    expect(result.parsingResult.wasSuccessful()).toBe(false);
  });

  it.each(['value', 'type', 'children', 'annotations'])('reports the attribute name %s in JSON and refuses it in YAML', (name) => {
    const json = jsonInstance({ _attributes: [name], [name]: { '@value': 'blue' } }) as never;
    const { parsingResult } = CedarReaders.json().getStrict().getTemplateInstanceReader().readFromObject(json);
    expect(parsingResult.wasSuccessful()).toBe(false);
    const yaml = `type: instance\nname: Names\nisBasedOn: https://example.org/t\nchildren:\n  _attributes:\n    ${name}:\n      value: blue\n`;
    expect(() => CedarReaders.yaml().getStrict().getTemplateInstanceReader().readFromString(yaml)).toThrow();
  });

  it('reports duplicate names in a JSON AV list', () => {
    const result = CedarReaders.json()
      .getStrict()
      .getTemplateInstanceReader()
      .readFromObject(jsonInstance({ _attributes: ['colour', 'colour'], colour: { '@value': 'blue' } }) as never);
    expect(result.parsingResult.wasSuccessful()).toBe(false);
  });

  it.each(['', ' '])('reports a child or an attribute-value group named %j, as Java refuses it', (name) => {
    const json = CedarReaders.json().getStrict().getTemplateInstanceReader();
    const yaml = CedarReaders.yaml().getStrict().getTemplateInstanceReader();
    const head = 'type: instance\nname: Blank\nisBasedOn: https://repo.metadatacenter.org/templates/blank\n';
    for (const { parsingResult } of [
      json.readFromObject(jsonInstance({ [name]: { '@value': 'x' } }) as never),
      json.readFromObject(jsonInstance({ [name]: ['colour'], colour: { '@value': 'blue' } }) as never),
      yaml.readFromString(`${head}children:\n  "${name}":\n    value: x\n`),
      yaml.readFromString(`${head}children:\n  "${name}":\n    colour:\n      value: blue\n`),
    ]) {
      expect(parsingResult.wasSuccessful()).toBe(false);
    }
  });

  it('reports a YAML attribute that collides with a child', () => {
    const result = CedarReaders.yaml().getStrict().getTemplateInstanceReader().readFromString(`
type: instance
name: Collisions
isBasedOn: https://repo.metadatacenter.org/templates/collisions
children:
  _title:
    value: ordinary
  _attributes:
    _title:
      value: attribute
`);
    expect(result.parsingResult.wasSuccessful()).toBe(false);
  });
});

describe('template-aware validation resolves JSON ambiguity', () => {
  it('reports an AV name that is also a declared ordinary field', () => {
    const title = CedarBuilders.textFieldBuilder().withSchemaName('Title').withSchemaDescription('').build();
    const attributes = CedarBuilders.attributeValueFieldBuilder().withSchemaName('Attributes').withSchemaDescription('').build();
    const attributeDeployment = attributes.createDeploymentBuilder('_attributes').build();
    const template = CedarBuilders.templateBuilder()
      .withSchemaName('Collision template')
      .withSchemaDescription('')
      .addChild(title, title.createDeploymentBuilder('_title').build())
      .addChild(attributes, attributeDeployment as never)
      .build();
    const parsed = CedarReaders.json()
      .getStrict()
      .getTemplateInstanceReader()
      .readFromObject(jsonInstance({ _attributes: ['_title'], _title: { '@value': 'ambiguous' } }) as never).instance;

    expect(InstanceValidator.validate(parsed, template).adheresToBlueprint()).toBe(false);
  });
});

describe('YAML attribute-value groups among the children', () => {
  const keys = ['type', 'name', 'children', 'id', 'annotations', 'value', 'isBasedOn'];
  const roundTrip = (container: InstanceDataContainer) => {
    const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instanceWith(container));
    return CedarReaders.yaml().getStrict().getTemplateInstanceReader().readFromString(yaml).instance.dataContainer;
  };

  it.each(keys)('keeps a group named %s, packed or in the unpacked shape edited by CEE', (key) => {
    const packed = ModelDrafts.create(() => new InstanceDataContainer());
    const group = ModelDrafts.create(() => new InstanceDataAttributeValueField(key));
    group.addValue('colour', new InstanceDataStringAtom('blue'));
    packed.setValue(key, group);
    const unpacked = ModelDrafts.create(() => new InstanceDataContainer());
    unpacked.setValue(key, [new InstanceDataAttributeValueFieldName('colour')]);
    unpacked.setValue('colour', new InstanceDataStringAtom('blue'));
    for (const container of [packed, unpacked]) {
      const read = roundTrip(container).values;
      expect(Object.keys(read)).toEqual([key]);
      expect(((read[key] as InstanceDataAttributeValueField).values['colour'] as InstanceDataStringAtom).value).toBe('blue');
    }
  });

  it('writes the groups after the other children', () => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    const group = ModelDrafts.create(() => new InstanceDataAttributeValueField('_attributes'));
    group.addValue('colour', new InstanceDataStringAtom('blue'));
    container.setValue('_attributes', group);
    container.setValue('_title', new InstanceDataStringAtom('ordinary'));
    const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getYamlAsJsonNode(instanceWith(container));
    expect(Object.keys(yaml.children as Record<string, unknown>)).toEqual(['_title', '_attributes']);
  });

  it.each(['type', 'properties', 'name', 'true', 'null', 'yes'])('preserves ordinary child key %s in both formats', (key) => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    container.setValue(key, new InstanceDataStringAtom('value'));
    const instance = instanceWith(container);
    const json = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance);
    const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getYamlAsJsonNode(instance);
    expect(json[key]).toEqual({ '@value': 'value' });
    expect((yaml.children as Record<string, unknown>)[key]).toEqual({ value: 'value' });
  });
});
