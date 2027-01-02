import { CedarBuilders, CedarReaders, CedarWriters, JsonNode } from '../../../../../src';
import * as YAML from 'yaml';

/**
 * The title, name and description every template, element and field states.
 *
 * The meta-schema requires `title`, `schema:name` and `schema:description` of each, and Java's reader
 * refuses an artifact that leaves one out or states null, wherever it sits in the document, and one
 * whose name is empty. These readers opened all of them. An empty description and an empty title are
 * admitted, as in Java, and the JSON Schema `description` is optional.
 *
 * The compatibility reader, which CEE opens a host's template with, still opens each of them, as it
 * opens an artifact that leaves out its other declarations. A designer's preview hands CEE a template
 * before its author has named it.
 *
 * The YAML readers hold a name and a description to the same rules, and have done so already. An
 * absent YAML description is the empty one, since the YAML writer leaves an empty description out.
 */

const field = CedarBuilders.textFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000001')
  .withSchemaName('Sample')
  .withSchemaDescription('A sample')
  .build();
const pageBreak = CedarBuilders.pageBreakFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000003')
  .withSchemaName('Break')
  .withSchemaDescription('A break')
  .build();
const attributeValue = CedarBuilders.attributeValueFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000004')
  .withSchemaName('Extra')
  .withSchemaDescription('Extra values')
  .build();
const element = CedarBuilders.templateElementBuilder()
  .withAtId('https://repo.metadatacenter.org/template-elements/00000000-0000-0000-0000-000000000002')
  .withSchemaName('Group')
  .withSchemaDescription('A group')
  .addChild(field, field.createDeploymentBuilder('inner').withIri('https://example.org/properties/inner').build())
  .build();
const template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000000')
  .withSchemaName('Samples')
  .withSchemaDescription('Samples')
  .addChild(field, field.createDeploymentBuilder('sample').withIri('https://example.org/properties/sample').build())
  .addChild(element, element.createDeploymentBuilder('group').withIri('https://example.org/properties/group').build())
  .addChild(
    field,
    field.createDeploymentBuilder('many').withIri('https://example.org/properties/many').withMultiInstance(true).build(),
  )
  .addChild(pageBreak, pageBreak.createDeploymentBuilder('break').build())
  .build();

type Kind = 'template' | 'element' | 'field';

const jsonWriters = CedarWriters.json().getStrict();
const JSON_DOCUMENTS: Record<string, JsonNode> = {
  template: jsonWriters.getTemplateWriter().getAsJsonNode(template),
  element: jsonWriters.getTemplateElementWriter().getAsJsonNode(element),
  field: jsonWriters.getFieldWriterForField(field).getAsJsonNode(field),
  attributeValue: jsonWriters.getFieldWriterForField(attributeValue).getAsJsonNode(attributeValue),
};

const yamlWriters = CedarWriters.yaml().getStrict();
const YAML_DOCUMENTS: Record<Kind, JsonNode> = {
  template: YAML.parse(yamlWriters.getTemplateWriter().getAsYamlString(template)),
  element: YAML.parse(yamlWriters.getTemplateElementWriter().getAsYamlString(element)),
  field: YAML.parse(yamlWriters.getFieldWriterForField(field).getAsYamlString(field)),
};

const ABSENT = Symbol('absent');

/** A copy of `document` with the value at `path` replaced, or removed when it is `ABSENT`. */
function withValue(document: JsonNode, path: Array<string | number>, value: unknown): JsonNode {
  const copy = JSON.parse(JSON.stringify(document));
  let node = copy;
  path.slice(0, -1).forEach((key) => (node = node[key]));
  const last = path[path.length - 1];
  if (value === ABSENT) delete node[last];
  else node[last] = value;
  return copy;
}

function readJson(kind: Kind, document: JsonNode, behavior: 'strict' | 'compatibility'): unknown {
  const readers = behavior === 'strict' ? CedarReaders.json().getStrict() : CedarReaders.json().getFebruary2024();
  const source = JSON.stringify(document);
  if (kind === 'template') return readers.getTemplateReader().readFromString(source).template;
  if (kind === 'element') return readers.getTemplateElementReader().readFromString(source).element;
  return readers.getTemplateFieldReader().readFromString(source).field;
}

function readYaml(kind: Kind, document: JsonNode, compact: boolean): unknown {
  const readers = compact ? CedarReaders.yaml().getStrictForCompact() : CedarReaders.yaml().getStrict();
  const source = YAML.stringify(document);
  if (kind === 'template') return readers.getTemplateReader().readFromString(source).template;
  if (kind === 'element') return readers.getTemplateElementReader().readFromString(source).element;
  return readers.getTemplateFieldReader().readFromString(source).field;
}

/** Where an artifact sits: the document it is read from, its kind, its path and the location a refusal names. */
type Place = [string, string, Kind, Array<string | number>, string, string];

const JSON_PLACES: Place[] = [
  ['a template', 'template', 'template', [], '/', 'A template'],
  ['an element read on its own', 'element', 'element', [], '/', 'An element'],
  ['a field read on its own', 'field', 'field', [], '/', 'A field'],
  ['an attribute-value field read on its own', 'attributeValue', 'field', ['items'], '/', 'A field'],
  ['a child field', 'template', 'template', ['properties', 'sample'], '/properties/sample', 'A field'],
  ['a child element', 'template', 'template', ['properties', 'group'], '/properties/group', 'An element'],
  [
    'a field in a child element',
    'template',
    'template',
    ['properties', 'group', 'properties', 'inner'],
    '/properties/group/properties/inner',
    'A field',
  ],
  ['a multiple child field', 'template', 'template', ['properties', 'many', 'items'], '/properties/many/items', 'A field'],
  ['a static child field', 'template', 'template', ['properties', 'break'], '/properties/break', 'A field'],
];

const RULES: Record<string, (artifact: string) => string> = {
  title: (artifact) => `${artifact} states the title of its JSON Schema.`,
  'schema:name': (artifact) => `${artifact} must have a name.`,
  'schema:description': (artifact) => `${artifact} states a description, which is empty where it has none.`,
};

const REFUSED: Array<[string, unknown, string]> = [
  ['title', ABSENT, 'absent'],
  ['title', null, 'null'],
  ['schema:name', ABSENT, 'absent'],
  ['schema:name', null, 'null'],
  ['schema:name', '', 'empty'],
  ['schema:description', ABSENT, 'absent'],
  ['schema:description', null, 'null'],
];

interface JsonCase {
  place: string;
  document: string;
  kind: Kind;
  path: Array<string | number>;
  where: string;
  artifact: string;
  key: string;
  value: unknown;
  stated: string;
}

const jsonCases = (statements: Array<[string, unknown, string]>): JsonCase[] =>
  JSON_PLACES.flatMap(([place, document, kind, path, where, artifact]) =>
    statements.map(([key, value, stated]) => ({ place, document, kind, path, where, artifact, key, value, stated })),
  );

const stating = ({ document, path, key, value }: JsonCase): JsonNode => withValue(JSON_DOCUMENTS[document], [...path, key], value);

describe('in JSON', () => {
  test.each(jsonCases(REFUSED))('in $place, the strict reader refuses a $key that is $stated', (statement) => {
    const { key, where, stated, artifact, kind } = statement;
    const opening = stated === 'absent' ? `No ${key} present at ${where}.` : `The ${key} at ${where} is ${stated}.`;
    expect(() => readJson(kind, stating(statement), 'strict')).toThrow(`${opening} ${RULES[key](artifact)}`);
  });

  test.each(jsonCases(REFUSED))('in $place, the compatibility reader still opens a $key that is $stated', (statement) => {
    expect(readJson(statement.kind, stating(statement), 'compatibility')).toBeTruthy();
  });

  const ADMITTED: Array<[string, unknown, string]> = [
    ['title', '', 'empty'],
    ['schema:description', '', 'empty'],
    ['description', ABSENT, 'absent'],
    ['description', null, 'null'],
    ['description', '', 'empty'],
  ];

  test.each(jsonCases(ADMITTED))('in $place, the strict reader reads a $key that is $stated', (statement) => {
    expect(readJson(statement.kind, stating(statement), 'strict')).toBeTruthy();
  });

  test('the strict reader reads each document as written', () => {
    for (const [, document, kind] of JSON_PLACES) {
      expect(readJson(kind, JSON_DOCUMENTS[document], 'strict')).toBeTruthy();
    }
  });
});

describe('in YAML', () => {
  const index = (key: string): number =>
    (YAML_DOCUMENTS.template['children'] as Array<JsonNode>).findIndex((child) => child['key'] === key);
  const YAML_PLACES: Array<[string, Kind, Array<string | number>]> = [
    ['a template', 'template', []],
    ['an element read on its own', 'element', []],
    ['a field read on its own', 'field', []],
    ['a child field', 'template', ['children', index('sample')]],
    ['a child element', 'template', ['children', index('group')]],
    ['a static child field', 'template', ['children', index('break')]],
  ];
  const READERS: Array<[string, boolean]> = [
    ['full', false],
    ['compact', true],
  ];

  const yamlCases = (statements: Array<[string, unknown, string]>) =>
    YAML_PLACES.flatMap(([place, kind, path]) =>
      READERS.flatMap(([form, compact]) =>
        statements.map(([key, value, stated]) => ({ place, kind, path, form, compact, key, value, stated })),
      ),
    );

  const REFUSED_IN_YAML: Array<[string, unknown, string]> = [
    ['name', ABSENT, 'absent'],
    ['name', null, 'null'],
    ['name', '', 'empty'],
    ['description', null, 'null'],
  ];

  test.each(yamlCases(REFUSED_IN_YAML))(
    'in $place, the $form reader refuses a $key that is $stated',
    ({ kind, path, compact, key, value }) => {
      expect(() => readYaml(kind, withValue(YAML_DOCUMENTS[kind], [...path, key], value), compact)).toThrow();
    },
  );

  const ADMITTED_IN_YAML: Array<[string, unknown, string]> = [
    ['description', ABSENT, 'absent'],
    ['description', '', 'empty'],
  ];

  test.each(yamlCases(ADMITTED_IN_YAML))(
    'in $place, the $form reader reads a $key that is $stated',
    ({ kind, path, compact, key, value }) => {
      expect(readYaml(kind, withValue(YAML_DOCUMENTS[kind], [...path, key], value), compact)).toBeTruthy();
    },
  );
});
