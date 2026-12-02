import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CedarWriters, InstanceInflater, JsonNode, JsonTemplateInstanceReader, JsonTemplateReader } from '../src';

/**
 * The stated nulls a stored template requires are kept at every level of an instance, for every key a
 * value can state as null, in the order the Java library writes a value's keys. Each document below is
 * the one the Java library writes for the same template and instance.
 */
const suite = join(__dirname, '..', 'cedar-test-artifacts', 'artifacts', 'cee-suite');
const NULLABLE = ['rdfs:label', '@language', 'skos:notation', 'skos:prefLabel'];

type Node = Record<string, any>;

const load = (number: string, kind: string): Node => JSON.parse(readFileSync(join(suite, number, `${kind}-${number}.json`), 'utf8'));

function written(template: Node, instance: Node): Node {
  instance['schema:isBasedOn'] = template['@id'];
  const model = JsonTemplateReader.getFebruary2024().readFromObject(template as JsonNode).template;
  const read = JsonTemplateInstanceReader.getFebruary2024().readFromObject(instance as JsonNode).instance;
  return CedarWriters.json().getFebruary2024().getTemplateInstanceWriter().getAsJsonNode(InstanceInflater.inflate(read, model)) as Node;
}

describe('a stated null the stored template requires', () => {
  test('is kept in a nested element for every key a value can state as null, in the order Java writes them', () => {
    const template = load('044', 'template');
    const instance = load('044', 'instance');
    template.properties['eDNA Sampling'].properties['Preservation of Sample'].required.push(...NULLABLE);
    for (const key of NULLABLE) instance['eDNA Sampling']['Preservation of Sample'][key] = null;
    // At the top level the template requires two of the four keys the value states as null.
    template.properties['Software'].required.push('skos:notation', '@language');
    for (const key of NULLABLE) instance['Software'][key] = null;

    const document = written(template, instance);
    expect(Object.entries(document['eDNA Sampling']['Preservation of Sample'])).toEqual([
      ['@value', 'Q'],
      ['rdfs:label', null],
      ['@language', null],
      ['skos:notation', null],
      ['skos:prefLabel', null],
    ]);
    expect(Object.entries(document['Software'])).toEqual([
      ['@value', 'Softy'],
      ['@language', null],
      ['skos:notation', null],
    ]);
  });

  test('is kept two elements deep', () => {
    const template = load('014', 'template');
    const instance = load('014', 'instance');
    template.properties['Element of Element'].properties['Single Text Element'].properties['Text Field in Element'].required.push(
      'skos:prefLabel',
      'rdfs:label',
    );
    const value = instance['Element of Element']['Single Text Element']['Text Field in Element'];
    value['skos:prefLabel'] = null;
    value['rdfs:label'] = null;

    const written014 = written(template, instance)['Element of Element']['Single Text Element']['Text Field in Element'];
    expect(Object.keys(written014)).toEqual(['@value', 'rdfs:label', 'skos:prefLabel']);
    expect(written014['rdfs:label']).toBeNull();
  });

  test('is kept after the identifier of a link value', () => {
    const template = load('027', 'template');
    const instance = load('027', 'instance');
    template.properties['Link here'].required = ['@id', 'rdfs:label', 'skos:notation'];
    instance['Link here']['rdfs:label'] = null;
    instance['Link here']['skos:notation'] = null;

    expect(Object.entries(written(template, instance)['Link here'])).toEqual([
      ['@id', 'https://metadatacenter.org'],
      ['rdfs:label', null],
      ['skos:notation', null],
    ]);
  });
});
