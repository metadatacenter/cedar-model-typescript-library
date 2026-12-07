import { CedarBuilders, CedarReaders, CedarWriters } from '../../../../src';

/**
 * An action's `to` is the position a `move` places its term at. Java's readers hold it as an
 * optional `int`, so they refuse a fraction, a number written as a decimal, a string and any number
 * past the range of an `int`, in JSON and in YAML. These readers took any value there, and a
 * position Java would refuse reached the model and the writer.
 */
const INTEGER = 'Expected an integer from -2147483648 to 2147483647.';
const JSON_READER = CedarReaders.json().getStrict().getTemplateFieldReader();
const YAML_READER = CedarReaders.yaml().getStrict().getTemplateFieldReader();

/** A controlled-term field, as Java's JSON writer writes one, with a move to `to`. */
function withMove(to: unknown): any {
  const field = CedarBuilders.controlledTermFieldBuilder().withSchemaName('term').build();
  const source: any = CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field);
  source['@id'] = 'https://example.org/fields/term';
  source._valueConstraints.classes = [
    { uri: 'https://example.org/classes/kept', label: 'Kept', prefLabel: 'Kept', type: 'OntologyClass', source: 'SLOT' },
  ];
  source._valueConstraints.actions = [
    { to, action: 'move', termUri: 'https://example.org/classes/moved', sourceUri: 'template', source: 'SLOT', type: 'OntologyClass' },
  ];
  return source;
}

const positionOf = (read: { field: unknown }): unknown => (read.field as any).valueConstraints.actions[0].to;

describe("an action's position", () => {
  test.each([0, 3, 2147483647, -2147483648])('reads %s, a Java int, from JSON', (to) => {
    expect(positionOf(JSON_READER.readFromObject(withMove(to)))).toBe(to);
    expect(positionOf(JSON_READER.readFromString(JSON.stringify(withMove(to))))).toBe(to);
  });

  test('reads a stated null as no position, as Java does', () => {
    expect(positionOf(JSON_READER.readFromObject(withMove(null)))).toBeNull();
  });

  test.each([
    [2147483648, '2147483648'],
    [-2147483649, '-2147483649'],
    [1.5, '1.5'],
    ['3', '"3"'],
    [true, 'true'],
  ])('refuses %j in JSON, as Java does', (to, shown) => {
    expect(() => JSON_READER.readFromObject(withMove(to))).toThrow(`Invalid to ${shown} at /_valueConstraints/actions/0/to. ${INTEGER}`);
  });

  test('refuses a position written as a decimal in JSON text', () => {
    const text = JSON.stringify(withMove(3)).replace('"to":3', '"to":3.0');
    expect(() => JSON_READER.readFromString(text)).toThrow(`Invalid to 3.0 at /_valueConstraints/actions/0/to. ${INTEGER}`);
  });

  /** The field as YAML, with its move's position written as `to`. */
  const yamlWithMove = (to: string) => {
    const read = JSON_READER.readFromObject(withMove(7)).field;
    const yaml = CedarWriters.yaml()
      .getStrict()
      .getFieldWriterForField(read as any)
      .getAsYamlString(read as any);
    expect(yaml).toMatch(/^( +)to: 7$/m);
    return yaml.replace(/^( +)to: 7$/m, `$1to: ${to}`);
  };

  test('reads a Java int from YAML, and refuses a decimal, a fraction or a number past the range', () => {
    expect(positionOf(YAML_READER.readFromString(yamlWithMove('2147483647')))).toBe(2147483647);
    for (const to of ['2147483648', '1.5', '3.0', '"3"']) {
      expect(() => YAML_READER.readFromString(yamlWithMove(to))).toThrow(INTEGER);
    }
  });
});
