import { SchemaArtifactValidator } from '../src/schema';
import { CedarBuilders, CedarReaders, CedarWriters, CedarYamlReaders } from '../src';

const prefixes: Record<string, string> = {
  schema: 'http://schema.org/',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  pav: 'http://purl.org/pav/',
  oslc: 'http://open-services.net/ns/core#',
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  skos: 'http://www.w3.org/2004/02/skos/core#',
};
const writers = CedarWriters.json().getStrict();
const readers = CedarReaders.json().getStrict();

test.each([
  'instance',
  'schema',
  'schemaValue',
  'schema:custom',
  'xsd',
  'xsdValue',
  'pav',
  'pavilion',
  'oslc',
  'oslcValue',
  'rdfs',
  'rdfsValue',
  'skos',
  'skosValue',
  'bibo',
  'biboValue',
])('preserves child %s and its property IRI in template and element JSON', (name) => {
  for (const multiple of [false, true]) {
    const iri = prefixes[name] ?? 'https://example.org/property/ordinary';
    const field = CedarBuilders.textFieldBuilder().withSchemaName('Ordinary field').withDescription('Fixture').build();
    let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Fixture').build();
    let element = CedarBuilders.templateElementBuilder().withSchemaName('Section').withDescription('Fixture').build();
    const placement = field.createDeploymentBuilder(name).withIri(iri).withMultiInstance(multiple).build();
    template = template.withChild(field, placement);
    element = element.withChild(field, placement);
    const templateJson: any = writers.getTemplateWriter().getAsJsonNode(template);
    const elementJson: any = writers.getTemplateElementWriter().getAsJsonNode(element);
    const readTemplate = readers.getTemplateReader().readFromObject(templateJson);
    const readElement = readers.getTemplateElementReader().readFromObject(elementJson);
    expect(readTemplate.parsingResult.wasSuccessful()).toBe(true);
    expect(readElement.parsingResult.wasSuccessful()).toBe(true);
    expect(writers.getTemplateWriter().getAsJsonNode(readTemplate.template)).toEqual(templateJson);
    expect(writers.getTemplateElementWriter().getAsJsonNode(readElement.element)).toEqual(elementJson);
    const yamlWriters = CedarWriters.yaml().getStrict();
    const yamlReaders = CedarYamlReaders.getStrict();
    const yamlTemplate = yamlReaders.getTemplateReader().readFromString(yamlWriters.getTemplateWriter().getAsYamlString(template));
    const yamlElement = yamlReaders
      .getTemplateElementReader()
      .readFromString(yamlWriters.getTemplateElementWriter().getAsYamlString(element));
    expect(yamlTemplate.parsingResult.wasSuccessful()).toBe(true);
    expect(yamlElement.parsingResult.wasSuccessful()).toBe(true);
    for (const restored of [
      writers.getTemplateWriter().getAsJsonNode(yamlTemplate.template),
      writers.getTemplateElementWriter().getAsJsonNode(yamlElement.element),
    ] as any[])
      expect(restored.properties['@context'].properties[name].enum).toEqual([iri]);
    for (const source of [templateJson, elementJson]) {
      expect(SchemaArtifactValidator.validate(source).canSave).toBe(true);
      expect(source.properties['@context'].properties[name].enum).toEqual([iri]);
      const required = source.properties['@context'].required;
      expect(new Set(required).size).toBe(required.length);
      if (prefixes[name] && source === templateJson)
        expect(source.properties['@context'].properties[name]).toEqual({ type: 'string', format: 'uri', enum: [iri] });
    }
  }
});

test.each(Object.keys(prefixes))('refuses to rebind the %s namespace through a child', (name) => {
  const field = CedarBuilders.textFieldBuilder().withSchemaName(name).withDescription('Fixture').build();
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Fixture').build();
  let element = CedarBuilders.templateElementBuilder().withSchemaName('Section').withDescription('Fixture').build();
  const placement = field.createDeploymentBuilder(name).withIri('https://example.org/rebound').build();
  template = template.withChild(field, placement);
  element = element.withChild(field, placement);
  expect(() => writers.getTemplateWriter().getAsJsonNode(template)).toThrow('conflicts with its JSON-LD namespace');
  const local: any = writers.getTemplateElementWriter().getAsJsonNode(element);
  expect(local.properties['@context'].properties[name].enum).toEqual(['https://example.org/rebound']);
});
