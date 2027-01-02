import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CedarWriters, JsonNode, JsonTemplateInstanceReader } from '../src';

/**
 * A controlled-term or link value can carry only some of its keys: a datatype with nothing else, a notation
 * without an identifier, two datatypes. Each expectation below is what the Java library writes when it reads
 * the same instance. A datatype alone writes nothing in YAML, and a notation or label carries the datatype
 * with it.
 */
const suite = join(__dirname, '..', 'cedar-test-artifacts', 'artifacts', 'cee-suite');

type Node = Record<string, any>;

function instanceWith(number: string, field: string, value: Node): Node {
  const document = JSON.parse(readFileSync(join(suite, number, `instance-${number}.json`), 'utf8'));
  document[field] = value;
  document['schema:name'] = 'Sparse';
  document['schema:isBasedOn'] = `https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000${number}`;
  return document;
}

function written(document: Node, field: string): { json: unknown; yaml: string; compact: string } {
  const instance = JsonTemplateInstanceReader.getFebruary2024().readFromObject(document as JsonNode).instance;
  const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
  const json = CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonNode(instance) as Node;
  return { json: json[field], yaml: yaml.getAsYamlString(instance), compact: yaml.getAsYamlString(instance, true) };
}

/** The lines the field's value takes in a YAML document, or null where the document leaves the field out. */
function yamlOf(yaml: string, field: string): string | null {
  const lines = yaml.split('\n');
  const start = lines.indexOf(`  ${field}:`);
  if (start < 0) return null;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('    ')) break;
    body.push(line.trim());
  }
  return body.join('\n');
}

const T = 'http://example.org/T';
const U = 'http://example.org/U';

describe('a controlled-term value with only some of its keys', () => {
  test.each<[string, Node, Node, string | null]>([
    ['a datatype alone', { '@type': T }, { '@type': T }, null],
    [
      'a datatype and a notation',
      { '@type': T, 'skos:notation': 'N' },
      { '@type': T, 'skos:notation': 'N' },
      `instanceType: "${T}"\nnotation: "N"`,
    ],
    ['a datatype and a label', { '@type': T, 'rdfs:label': 'L' }, { 'rdfs:label': 'L', '@type': T }, `instanceType: "${T}"\nlabel: "L"`],
    [
      'two datatypes and an identifier',
      { '@type': [T, U], '@id': 'http://example.org/x' },
      { '@id': 'http://example.org/x', '@type': [T, U] },
      `instanceType:\n- "${T}"\n- "${U}"\nid: "http://example.org/x"`,
    ],
    ['a notation alone', { 'skos:notation': 'N' }, { 'skos:notation': 'N' }, 'notation: "N"'],
    ['nothing', {}, {}, null],
  ])('%s is written as the Java library writes it', (_name, value, json, yaml) => {
    const out = written(instanceWith('042', 'Controlled Field', value), 'Controlled Field');
    expect(JSON.stringify(out.json)).toBe(JSON.stringify(json));
    expect(yamlOf(out.yaml, 'Controlled Field')).toBe(yaml);
    expect(yamlOf(out.compact, 'Controlled Field')).toBe(yaml);
  });
});

describe('a link value with only some of its keys', () => {
  test.each<[string, Node, Node, string | null]>([
    [
      'a datatype and a notation',
      { '@type': T, 'skos:notation': 'N' },
      { '@type': T, 'skos:notation': 'N' },
      `instanceType: "${T}"\nnotation: "N"`,
    ],
    ['a notation alone', { 'skos:notation': 'N' }, { 'skos:notation': 'N' }, 'notation: "N"'],
    ['a datatype alone', { '@type': T }, { '@type': T }, null],
    [
      'a datatype and an identifier',
      { '@type': T, '@id': 'https://example.org/x' },
      { '@id': 'https://example.org/x', '@type': T },
      `instanceType: "${T}"\nid: "https://example.org/x"`,
    ],
    [
      'an identifier and a label',
      { '@id': 'https://example.org/x', 'rdfs:label': 'L' },
      { '@id': 'https://example.org/x', 'rdfs:label': 'L' },
      'id: "https://example.org/x"\nlabel: "L"',
    ],
    ['nothing', {}, {}, null],
  ])('%s is written as the Java library writes it', (_name, value, json, yaml) => {
    const out = written(instanceWith('027', 'Link here', value), 'Link here');
    expect(JSON.stringify(out.json)).toBe(JSON.stringify(json));
    expect(yamlOf(out.yaml, 'Link here')).toBe(yaml);
    expect(yamlOf(out.compact, 'Link here')).toBe(yaml);
  });
});
