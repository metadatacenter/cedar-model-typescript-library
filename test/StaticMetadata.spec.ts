import { ModelCopies, ModelDrafts } from '../src';
import { CedarBuilders, CedarReaders, CedarWriters, CedarArtifactId, Language, Annotations, AnnotationAtValue } from '../src';

for (const build of [
  CedarBuilders.imageFieldBuilder,
  CedarBuilders.youtubeFieldBuilder,
  CedarBuilders.richTextFieldBuilder,
  CedarBuilders.sectionBreakFieldBuilder,
  CedarBuilders.pageBreakFieldBuilder,
]) {
  test(`${build.name} retains complete static field metadata in JSON`, () => {
    let field = build().withSchemaName('Static field').withSchemaIdentifier('identifier').build();
    field = ModelCopies.withChanges(field, { language: Language.forValue('fr') });
    field = ModelCopies.withChanges(field, { pav_derivedFrom: CedarArtifactId.forValue('https://example.org/source') });
    field = ModelCopies.withChanges(field, { pav_previousVersion: CedarArtifactId.forValue('https://example.org/previous') });
    const annotations = ModelDrafts.create(() => new Annotations());
    annotations.add(new AnnotationAtValue('https://example.org/terms/note', 'Preserved'));
    field = ModelCopies.withChanges(field, { annotations });
    const writer = CedarWriters.json().getStrict().getFieldWriterForField(field);
    const json = writer.getAsJsonNode(field);
    expect(json['schema:identifier']).toBe('identifier');
    expect(json['pav:derivedFrom']).toBe('https://example.org/source');
    expect(json['pav:previousVersion']).toBe('https://example.org/previous');
    expect(json['@context']).toMatchObject({ '@language': 'fr', _annotations: '@nest' });
    expect(Object.keys(json['@context'] as object).at(-1)).toBe('_annotations');
    expect(json['_annotations']).toEqual({ 'https://example.org/terms/note': { '@value': 'Preserved' } });
    const restored = CedarReaders.json().getStrict().getTemplateFieldReader().readFromObject(json).field;
    expect(writer.getAsJsonNode(restored)).toEqual(json);
    const plain = build().withSchemaName('Plain').build();
    expect(writer.getAsJsonNode(plain)['@context']).not.toHaveProperty('@language');
    expect(writer.getAsJsonNode(plain)['@context']).not.toHaveProperty('_annotations');
  });
}
