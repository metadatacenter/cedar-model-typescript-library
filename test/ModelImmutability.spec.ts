import {
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ExactDecimal,
  InstanceDataContainer,
  InstanceDataEmptyAtom,
  InstanceDataStringAtom,
  JsonPath,
  JsonArtifactParsingResult,
  JsonTemplateFieldReader,
  JsonTemplateInstanceReader,
  ModelCopies,
  ModelDrafts,
  ReservedNames,
  SchemaExtensions,
  Template,
  TemplateInstance,
  Annotations,
  AnnotationAtValue,
  Iri,
  CedarArtifactId,
  CedarUser,
  Language,
  ChildDeploymentInfo,
  InstanceInflater,
  YamlTemplateFieldReader,
  YamlTemplateInstanceReader,
} from '../src';
import { StoredForm } from '../src/org/metadatacenter/model/cedar/template-instance/StoredForm';
import { StoredValueRequirements } from '../src/org/metadatacenter/model/cedar/StoredValueRequirements';
import { TextFieldImpl } from '../src/org/metadatacenter/model/cedar/field/dynamic/textfield/TextFieldImpl';
import { CompareFileFormat } from '../src/org/metadatacenter/model/cedar/types/helper-types/CompareFileFormat';
import { CompareFileSource } from '../src/org/metadatacenter/model/cedar/types/helper-types/CompareFileSource';
import { orderedView } from '../src/org/metadatacenter/io/writer/orderedView';
import vm from 'node:vm';

describe('immutable model ownership', () => {
  it('detaches builder inputs and each build while allowing builder reuse', () => {
    const labels = ['Initial'];
    const builder = CedarBuilders.textFieldBuilder().withSchemaName('Answer').withAlternateLabels(labels);
    labels.push('Outside');
    const first = builder.build();
    builder.addAlternateLabel('Later');
    const second = builder.build();
    expect(first.skos_altLabel).toEqual(['Initial']);
    expect(second.skos_altLabel).toEqual(['Initial', 'Later']);
    expect(() => Object.assign(first, { schema_name: 'Changed' })).toThrow(TypeError);
    expect(() => Object.assign(first.valueConstraints, { minLength: 99 })).toThrow(TypeError);
    expect(() => (first.skos_altLabel as string[]).push('Injected')).toThrow(TypeError);
    const json = CedarWriters.json().getStrict().getFieldWriterForField(first).getAsJsonNode(first);
    (json['skos:altLabel'] as string[]).push('Export only');
    expect(first.skos_altLabel).toEqual(['Initial']);
  });

  it('shares unchanged immutable children and protects child deployments and indexes', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Answer').build();
    const placement = field.createDeploymentBuilder('Answer').withLabel('Shown').build();
    const original = CedarBuilders.templateBuilder().withSchemaName('Study').addChild(field, placement).build();
    expect(original.getField('Answer')).toBe(field);
    expect(original.getChildInfo('Answer')).toBe(placement);
    const renamed = original.withChanges({ schema_name: 'Renamed' });
    expect(renamed.getField('Answer')).toBe(field);
    expect(original.schema_name).toBe('Study');
    const added = renamed.withChild(field, field.createDeploymentBuilder('Other').build());
    expect(added.getChildrenInfo().children).toHaveLength(2);
    expect(original.getChildrenInfo().children).toHaveLength(1);
    expect(() => original.addChild(field, placement)).toThrow(TypeError);
    expect(() => {
      placement.label = 'Changed';
    }).toThrow(TypeError);
    expect(() => original.getChildrenInfo().add(placement)).toThrow(TypeError);
  });

  it('publishes immutable JSON and YAML reader results without retaining source aliases', () => {
    const built = CedarBuilders.textFieldBuilder().withSchemaName('Answer').withAlternateLabels(['Label']).build();
    const json = CedarWriters.json().getStrict().getFieldWriterForField(built).getAsJsonNode(built);
    const read = CedarReaders.json().getStrict().getTemplateFieldReader().readFromObject(json).field;
    (json['skos:altLabel'] as string[]).push('Source only');
    expect(read.skos_altLabel).toEqual(['Label']);
    expect(Object.isFrozen(read.valueConstraints)).toBe(true);
    const yaml = CedarWriters.yaml().getStrict().getFieldWriterForField(built).getAsYamlString(built);
    const reread = CedarReaders.yaml().getStrict().getTemplateFieldReader().readFromString(yaml).field;
    expect(() => Object.assign(reread, { schema_name: 'Changed' })).toThrow(TypeError);
  });

  it('detaches nested instance working data and keeps editing drafts independent', () => {
    const input = ModelDrafts.create(() => new InstanceDataContainer());
    input.setValue('Answer', new InstanceDataStringAtom('First'));
    const instance = CedarBuilders.templateInstanceBuilder().withDataContainer(input).build();
    input.setValue('Answer', new InstanceDataStringAtom('Outside'));
    expect((instance.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('First');
    expect(() => instance.dataContainer.setValue('Answer', new InstanceDataStringAtom('Injected'))).toThrow(TypeError);
    const draft = ModelDrafts.copyOf(instance);
    draft.dataContainer.setValue('Answer', new InstanceDataStringAtom('Edited'));
    const saved = ModelDrafts.finish(draft);
    draft.dataContainer.removeValue('Answer');
    expect((saved.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('Edited');
    expect((instance.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('First');
  });

  it('retains reader evidence and ordering when snapshots detach the graph', () => {
    const input = ModelDrafts.create(() => new InstanceDataContainer());
    input.setValue(
      '51',
      ModelDrafts.create(() => new InstanceDataStringAtom('value')),
    );
    input.setValue('3', new InstanceDataStringAtom('other'));
    StoredForm.recordKeyOrder(input.values, ['51', '3']);
    StoredForm.recordNulls(input.values['51'] as object, ['@type']);
    const terms = { '@type': { '@id': 'rdf:type' } };
    StoredForm.recordContextTerms(input, terms);
    StoredValueRequirements.record(input, '51', ['@type']);
    const snapshot = ModelCopies.snapshot(input);
    terms['@type']['@id'] = 'Changed';
    expect(StoredForm.keysInOrder(snapshot.values)).toEqual(['51', '3']);
    expect(StoredForm.nullsOf(snapshot.values['51'] as object)).toEqual(['@type']);
    expect(StoredForm.contextTermsOf(snapshot)).toEqual({ '@type': { '@id': 'rdf:type' } });
    expect(StoredValueRequirements.of(snapshot, '51')).toEqual(['@type']);
    expect(Object.isFrozen(StoredForm.contextTermsOf(snapshot))).toBe(true);
  });

  it('protects nested extensions, collection contents and cyclic graph ownership', () => {
    const field = CedarBuilders.textFieldBuilder()
      .withSchemaName('Answer')
      .withExtensions(new SchemaExtensions({ ex: 'https://example.org/' }, { 'ex:details': { labels: ['a'] } }))
      .build();
    const exported = field.extensions.properties;
    (exported['ex:details'] as { labels: string[] }).labels.push('outside');
    expect(field.extensions.properties).toEqual({ 'ex:details': { labels: ['a'] } });
    const value = { label: 'original' };
    const input = { map: new Map([['key', value]]), set: new Set([value]), self: null as unknown };
    input.self = input;
    const held = ModelCopies.snapshot(input);
    expect(held.self).toBe(held);
    expect(held.map.get('key')).toBe([...held.set][0]);
    value.label = 'outside';
    expect(held.map.get('key')?.label).toBe('original');
    expect(() => held.map.set('other', value)).toThrow(TypeError);
    expect(() => held.set.add(value)).toThrow(TypeError);
    held.map.forEach((_value, _key, map) => expect(map).toBe(held.map));
    const draft = ModelDrafts.copyOf(held);
    draft.map.set('other', value);
    draft.set.add(value);
    expect(held.map.size).toBe(1);
    expect(held.set.size).toBe(1);
  });
  it('protects direct constructors and factories, and confines writes to explicit drafts', () => {
    const atom = new InstanceDataStringAtom('Value');
    expect(() => Object.assign(atom, { value: 'Changed' })).toThrow(TypeError);
    expect(() => new InstanceDataContainer().setValue('Answer', atom)).toThrow(TypeError);
    expect(() => new Annotations().add(new AnnotationAtValue('https://example.org/terms/note', 'value'))).toThrow(TypeError);
    expect(Object.isFrozen(Template.buildEmptyWithNullValues())).toBe(true);
    expect(Object.isFrozen(TemplateInstance.buildEmptyWithNullValues())).toBe(true);
    expect(Object.isFrozen(ChildDeploymentInfo.empty())).toBe(true);
    expect(Object.isFrozen(new Iri('urn:value'))).toBe(true);
    expect(() => ModelDrafts.assign(atom, { value: 'Changed' })).toThrow(TypeError);
    const draft = ModelDrafts.copyOf(atom);
    ModelDrafts.assign(draft, { language: 'fr' });
    expect(draft.language).toBe('fr');
    expect(atom.value).toBe('Value');
    expect(() =>
      ModelDrafts.create(() => {
        throw new Error('construction failed');
      }),
    ).toThrow('construction failed');
    expect(Object.isFrozen(new InstanceDataStringAtom('After failure'))).toBe(true);
  });

  it('replaces children without duplicating or reordering deployments', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Answer').build();
    const parent = CedarBuilders.templateBuilder()
      .withSchemaName('Study')
      .addChild(field, field.createDeploymentBuilder('First').build())
      .addChild(field, field.createDeploymentBuilder('Second').build())
      .build();
    const renamed = field.withChanges({ schema_name: 'Renamed' });
    const next = parent.withChild(renamed, parent.getChildInfo('First')!);
    expect(next.getChildrenInfo().children.map((child) => child.name)).toEqual(['First', 'Second']);
    expect(next.getField('First')).toBe(renamed);
    expect(next.getField('Second')).toBe(field);
    expect(parent.getField('First')).toBe(field);
  });

  it('keeps instance builder inputs private and completes instances without editing the input', () => {
    const input = ModelDrafts.create(() => new InstanceDataContainer());
    input.setValue('Answer', new InstanceDataStringAtom('Initial'));
    const builder = CedarBuilders.templateInstanceBuilder().withDataContainer(input);
    input.setValue('Answer', new InstanceDataStringAtom('Outside'));
    const first = builder.build();
    builder.withDataValue('Answer', new InstanceDataStringAtom('Next'));
    expect((first.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('Initial');
    expect((builder.build().dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('Next');
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Answer').build();
    const template = CedarBuilders.templateBuilder()
      .withSchemaName('Study')
      .addChild(field, field.createDeploymentBuilder('Answer').withIri('urn:answer').build())
      .build();
    const completed = InstanceInflater.inflate(first, template);
    expect(first.dataContainer.iris.Answer).toBeUndefined();
    expect(completed.dataContainer.iris.Answer).toBe('urn:answer');
    expect(Object.isFrozen(completed.dataContainer)).toBe(true);
    const fromCompleted = CedarBuilders.templateInstanceBuilder()
      .withDataContainer(completed.dataContainer)
      .withDataValue('Answer', new InstanceDataStringAtom('Another'))
      .build();
    expect((completed.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('Initial');
    expect((fromCompleted.dataContainer.values.Answer as InstanceDataStringAtom).value).toBe('Another');
  });

  it('preserves collection iteration, sparse arrays and symbols without writable aliases', () => {
    const marker = Symbol('marker');
    const sparse: string[] = [];
    sparse.length = 3;
    sparse[1] = 'middle';
    const held = ModelCopies.snapshot({ map: new Map([['key', { value: 1 }]]), set: new Set(['one']), sparse, [marker]: { value: 2 } });
    expect(held.map.has('key')).toBe(true);
    expect([...held.map.keys()]).toEqual(['key']);
    expect([...held.map.values()]).toEqual([{ value: 1 }]);
    expect(held.set.has('one')).toBe(true);
    expect([...held.set.keys()]).toEqual(['one']);
    expect([...held.set.entries()]).toEqual([['one', 'one']]);
    held.set.forEach((value, key, set) => {
      expect(value).toBe(key);
      expect(set).toBe(held.set);
    });
    expect(held.sparse.length).toBe(3);
    expect(0 in held.sparse).toBe(false);
    expect(() => Object.assign(held[marker], { value: 3 })).toThrow(TypeError);
    expect(ModelCopies.snapshot(held)).toBe(held);
    expect(() =>
      ModelCopies.snapshot({
        get secret() {
          return 'computed';
        },
      }),
    ).toThrow('data properties');
  });

  it('freezes standalone instance reader helpers and detaches caller inputs', () => {
    const rawAtom = { '@type': ['https://example.org/T'] };
    const emptyAtom = JsonTemplateInstanceReader.readValueNode(rawAtom) as InstanceDataEmptyAtom;
    expect(Object.isFrozen(emptyAtom)).toBe(true);
    rawAtom['@type'].push('https://example.org/Mutated');
    expect(emptyAtom.statedTypes).toEqual(['https://example.org/T']);

    const strAtom = JsonTemplateInstanceReader.readValueNode({ '@value': 'hi' });
    expect(Object.isFrozen(strAtom)).toBe(true);

    const rawEl = { a: { '@type': ['https://example.org/T'] } };
    const jsonEl = JsonTemplateInstanceReader.getStrict().readElementInstanceData(rawEl, new JsonPath(), new JsonArtifactParsingResult());
    expect(Object.isFrozen(jsonEl)).toBe(true);
    expect((jsonEl.values.a as InstanceDataEmptyAtom).discarded).not.toBe(rawEl.a);

    const yamlEl = YamlTemplateInstanceReader.getStrict().readElementInstanceData({ children: { a: { value: 'v' } } });
    expect(Object.isFrozen(yamlEl)).toBe(true);
    expect(() => JsonTemplateInstanceReader.readValueNode({ '@value': { nested: 1 } as unknown as string })).toThrow();
    const malformedCtxEl = JsonTemplateInstanceReader.getStrict().readElementInstanceData(
      { '@context': { extra: { nested: 1 }, good: 'https://example.org/p' } },
      new JsonPath(),
      new JsonArtifactParsingResult(),
    );
    expect(malformedCtxEl.hasIri('extra')).toBe(false);
    expect(malformedCtxEl.iris.good).toBe('https://example.org/p');
  });

  it('detaches YAML altLabels and returns fresh editable JSON schema nodes', () => {
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Answer').withAlternateLabels(['Alt']).build();
    const yamlNode = CedarWriters.yaml().getStrict().getFieldWriterForField(field).getYamlAsJsonNode(field);
    expect(yamlNode.altLabels).not.toBe(field.skos_altLabel);
    (yamlNode.altLabels as string[]).push('Export only');
    expect(field.skos_altLabel).toEqual(['Alt']);

    const draftField = ModelDrafts.copyOf(field);
    const draftYamlNode = CedarWriters.yaml().getStrict().getFieldWriterForField(draftField).getYamlAsJsonNode(draftField);
    (draftYamlNode.altLabels as string[]).push('Draft export only');
    expect(draftField.skos_altLabel).toEqual(['Alt']);

    const fieldWriter = CedarWriters.json().getStrict().getFieldWriterForField(field);
    const firstJson = fieldWriter.getAsJsonNode(field);
    const secondJson = fieldWriter.getAsJsonNode(field);
    expect(firstJson.properties).not.toBe(secondJson.properties);
    expect(Object.isFrozen(firstJson.properties)).toBe(false);
    (firstJson.properties as Record<string, unknown>)['@value'] = { type: 'string' };
    expect((secondJson.properties as Record<string, unknown>)['@value']).toEqual({ type: ['string', 'null'] });

    const template = CedarBuilders.templateBuilder()
      .withSchemaName('Study')
      .addChild(field, field.createDeploymentBuilder('Answer').build())
      .build();
    const templateWriter = CedarWriters.json().getStrict().getTemplateWriter();
    const t1 = templateWriter.getAsJsonNode(template);
    const t2 = templateWriter.getAsJsonNode(template);
    expect(t1['@context']).not.toBe(t2['@context']);
    expect(Object.isFrozen(t1['@context'])).toBe(false);
  });

  it('protects ReservedNames, reader maps, ExactDecimal, __proto__ changes, and built-ins', () => {
    expect(() => (ReservedNames.TEMPLATE_INSTANCE_YAML_KEYS as Set<string>).add('x')).toThrow(TypeError);
    expect(() => (ReservedNames.NESTED_ELEMENT_INSTANCE_YAML_KEYS as Set<string>).add('x')).toThrow(TypeError);
    expect(() => (ReservedNames.STANDALONE_ELEMENT_INSTANCE_YAML_KEYS as Set<string>).add('x')).toThrow(TypeError);
    expect(() => (JsonTemplateFieldReader.dynamicTypeReaderMap as Map<unknown, unknown>).clear()).toThrow(TypeError);
    expect(() => (YamlTemplateFieldReader.readerMap as Map<unknown, unknown>).clear()).toThrow(TypeError);

    const template = CedarBuilders.templateBuilder().withSchemaName('Study').build();
    const spoofed = template.withChanges(JSON.parse('{"__proto__":{"spoofed":true}}'));
    expect(spoofed instanceof Template).toBe(true);
    expect((spoofed as unknown as { spoofed?: boolean }).spoofed).toBeUndefined();

    const draftTemplate = ModelDrafts.copyOf(template);
    ModelDrafts.assign(draftTemplate, JSON.parse('{"__proto__":{"spoofed":true}}'));
    expect(draftTemplate instanceof Template).toBe(true);

    const exact = ExactDecimal.forValue('9007199254740993');
    const numericField = CedarBuilders.numericFieldBuilder().withSchemaName('Big').withMinValue(exact).build();
    const numericDraft = ModelDrafts.copyOf(numericField);
    expect(Object.isFrozen(numericDraft.valueConstraints.minValue)).toBe(true);
    expect(numericDraft.valueConstraints.minValue).toBe(exact);

    const crossRealmMap = vm.runInNewContext('new Map([["k", { v: 1 }]])');
    const crossRealmSet = vm.runInNewContext('new Set([{ v: 2 }])');
    const snap = ModelCopies.snapshot({ m: crossRealmMap, s: crossRealmSet });
    expect(snap.m.get('k')).toEqual({ v: 1 });
    expect(Object.isFrozen(snap.m.get('k'))).toBe(true);
    expect(Object.prototype.toString.call(snap.m)).toBe('[object FrozenMap]');
    expect(Object.prototype.toString.call(snap.s)).toBe('[object FrozenSet]');
    expect([...snap.s]).toEqual([{ v: 2 }]);
    expect(() => ModelCopies.snapshot({ d: new Date() })).toThrow(TypeError);
    expect(() => ModelCopies.snapshot({ r: /abc/ })).toThrow(TypeError);
    expect(() => ModelDrafts.create(async () => new InstanceDataContainer())).toThrow(TypeError);
  });

  it('copies plain objects without attempting a Map or Set brand check', () => {
    const entries = jest.spyOn(Map.prototype, 'entries');
    const values = jest.spyOn(Set.prototype, 'values');
    try {
      const snap = ModelCopies.snapshot({ a: { b: [{ c: 1 }] }, d: Object.create(null) });
      expect(snap.a.b[0]).toEqual({ c: 1 });
      expect(Object.isFrozen(snap.a.b[0])).toBe(true);
      expect(entries).not.toHaveBeenCalled();
      expect(values).not.toHaveBeenCalled();
    } finally {
      entries.mockRestore();
      values.mockRestore();
    }
    class LocalMap extends Map<string, number> {}
    const subclass = ModelCopies.snapshot({ m: new LocalMap([['k', 1]]) });
    expect(subclass.m.get('k')).toBe(1);
    expect(Object.prototype.toString.call(subclass.m)).toBe('[object FrozenMap]');
  });

  it('clears stale StoredValueRequirements on genuine child replacement but keeps them for same-field updates', () => {
    const fieldA = CedarBuilders.textFieldBuilder().withSchemaName('A').build();
    const fieldB = CedarBuilders.textFieldBuilder().withSchemaName('B').build();
    const parent = ModelDrafts.create(() => Template.buildEmptyWithNullValues());
    parent.addChild(fieldA, fieldA.createDeploymentBuilder('Answer').build());
    StoredValueRequirements.record(parent, 'Answer', ['@value', 'rdfs:label']);
    const published = ModelDrafts.finish(parent);

    const sameOriginUpdate = published.withChild(fieldA.withChanges({ schema_name: 'A renamed' }), published.getChildInfo('Answer')!);
    expect(StoredValueRequirements.of(sameOriginUpdate, 'Answer')).toEqual(['@value', 'rdfs:label']);

    const replaced = published.withChild(fieldB, published.getChildInfo('Answer')!);
    expect(StoredValueRequirements.of(replaced, 'Answer')).toEqual([]);
  });

  it('guards builder inputs, internal factories, string wrappers, metadata mutations, and orderedView updates', () => {
    const atoms = [new InstanceDataStringAtom('one')];
    const builder = CedarBuilders.templateInstanceBuilder().withDataValue('List', atoms);
    atoms.push(new InstanceDataStringAtom('two'));
    expect(builder.build().dataContainer.values.List).toHaveLength(1);

    expect(Object.isFrozen(TextFieldImpl.buildEmpty())).toBe(true);
    expect(Object.isFrozen(CompareFileFormat.JSON)).toBe(true);
    expect(Object.isFrozen(CompareFileSource.TS_LIB)).toBe(true);
    expect(ChildDeploymentInfo.empty()).toBe(ChildDeploymentInfo.empty());
    expect(ChildDeploymentInfo.standalone()).toBe(ChildDeploymentInfo.standalone());

    expect(() => new Iri(123 as unknown as string)).toThrow(TypeError);
    expect(() => CedarArtifactId.forValue({} as unknown as string)).toThrow(TypeError);
    expect(() => CedarUser.forValue({} as unknown as string)).toThrow(TypeError);
    expect(() => Language.forValue({} as unknown as string)).toThrow(TypeError);

    const frozenContainer = new InstanceDataContainer();
    expect(() => frozenContainer.removeValue('a')).toThrow(TypeError);
    expect(() => frozenContainer.removeIri('a')).toThrow(TypeError);
    expect(() => StoredForm.recordNulls(frozenContainer, ['@value'])).toThrow(TypeError);
    expect(() => StoredValueRequirements.record(frozenContainer, 'a', ['@value'])).toThrow(TypeError);

    const ext = new SchemaExtensions({ ex: 'https://example.org/' }, { 'ex:big': ExactDecimal.forValue('9007199254740993') });
    expect(ExactDecimal.isExact(ext.properties['ex:big'])).toBe(true);

    const view = orderedView({ '2': 'two', b: 'b', '1': 'one' } as Record<string, string>, ['b', '2', '1']);
    expect(Object.keys(view)).toEqual(['b', '2', '1']);
    view.c = 'c';
    delete view['2'];
    expect(Object.keys(view)).toEqual(['b', '1', 'c']);
  });
});
