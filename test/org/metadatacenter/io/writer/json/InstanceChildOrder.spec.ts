import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CedarWriters, InstanceInflater, JsonNode, JsonTemplateInstanceReader, JsonTemplateReader } from '../../../../../../src';

/**
 * The Java reader keeps an instance's children in the order its document states them, an attribute-value
 * field's attributes among them, and its writer writes them back in that order. Its inflater orders them
 * as the template does instead, each attribute right after the field that names it. This library keeps
 * an attribute inside the field that names it, and wrote it right after that field in either case, so an
 * instance read from JSON and written again placed an attribute where Java does not.
 *
 * The shared corpus's instances/013 states the three attributes of `Attribute Value Field Root` after
 * every other child, in reverse order, while the field lists them in order.
 */
const artifacts = join(__dirname, '..', '..', '..', '..', '..', '..', 'cedar-test-artifacts', 'artifacts');
const read = (relative: string): string => readFileSync(join(artifacts, relative), 'utf8');
const attributes = ['Attribute Value Field Root 1', 'Attribute Value Field Root 2', 'Attribute Value Field Root 3'];

describe("an instance's children", () => {
  test('read from JSON and written again, are written byte for byte as Java writes them', () => {
    const instance = JsonTemplateInstanceReader.getStrict().readFromString(read('instances/013/instance-013.json')).instance;
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
    const java = read('instances/013/instance-013-generated-java-artifact-lib.json');

    expect(writer.getAsJsonString(instance) + '\n').toBe(java);
    expect(Object.keys(writer.getAsJsonNode(instance))).toEqual(Object.keys(JSON.parse(java)));
  });

  test('keep the order the document stated them in, attributes included', () => {
    const stored = JSON.parse(read('instances/013/instance-013.json')) as Record<string, unknown>;
    const instance = JsonTemplateInstanceReader.getStrict().readFromObject(stored as JsonNode).instance;
    const written = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance);

    const children = (document: object): string[] => Object.keys(document).filter((key) => key.startsWith('Attribute Value'));
    expect(children(written)).toEqual(children(stored));
    expect(children(stored).slice(-3)).toEqual([...attributes].reverse());
    expect(written['Attribute Value Field Root']).toEqual(attributes);
  });

  test('keep the order the text stated an array-index attribute in, and follow its field where that order is not known', () => {
    const text =
      '{ "@context": {}, "@id": "https://repo.metadatacenter.org/template-instances/1", ' +
      '"schema:isBasedOn": "https://repo.metadatacenter.org/templates/1", "schema:name": "Order", ' +
      '"group": ["51"], "Other": { "@value": "other" }, "51": { "@value": "data" } }';
    // JavaScript lists an array-index key first; the text states it last.
    expect(Object.keys(JSON.parse(text))[0]).toBe('51');
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
    const children = (written: string): string[] => ['"group"', '"Other"', '"51":'].sort((a, b) => written.indexOf(a) - written.indexOf(b));

    const fromText = JsonTemplateInstanceReader.getStrict().readFromString(text).instance;
    expect(children(writer.getAsJsonString(fromText))).toEqual(['"group"', '"Other"', '"51":']);
    const fromObject = JsonTemplateInstanceReader.getStrict().readFromObject(JSON.parse(text)).instance;
    expect(children(writer.getAsJsonString(fromObject))).toEqual(['"group"', '"51":', '"Other"']);
  });

  test('completed against the template, follow the template, each attribute after the field that names it, as in Java', () => {
    const suite = 'cee-suite/013';
    const template = JsonTemplateReader.getStrict().readFromString(read(`${suite}/template-013.json`)).template;
    const document = JSON.parse(read(`${suite}/instance-013.json`)) as Record<string, unknown>;
    // The suite's instance names no template, and both writers refuse an instance that names none.
    document['schema:isBasedOn'] = JSON.parse(read(`${suite}/template-013.json`))['@id'];
    const instance = JsonTemplateInstanceReader.getStrict().readFromObject(document as JsonNode).instance;
    const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();

    const children = (written: JsonNode): string[] => Object.keys(written).filter((key) => key.startsWith('Attribute Value'));
    expect(children(writer.getAsJsonNode(instance)).slice(-3)).toEqual([...attributes].reverse());
    const completed = InstanceInflater.inflate(instance, template);
    const expected = ['Attribute Value Field Root', ...attributes, 'Attribute Value Element Multiple', 'Attribute Value Element Single'];
    expect(children(writer.getAsJsonNode(completed))).toEqual(expected);
    expect(children(JSON.parse(writer.getAsJsonString(completed)))).toEqual(expected);
  });
});
