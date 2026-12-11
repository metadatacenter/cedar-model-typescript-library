import { ModelCopies } from '../../../../../src';
import { CedarJsonReaders, CedarYamlReaders, CedarWriters } from '../../../../../src';

const writer = CedarWriters.json().getStrict().getTemplateInstanceWriter();
const baseYaml = 'type: instance\nname: "Example"\nisBasedOn: "https://example.org/template"\nchildren:\n  field:\n    value: "data"\n';

// A template instance requires its description, so Java writes it beside the name whether or not the
// source states one, and an instance read from either serialization is written as the same document.
describe('Java instance description insertion order', () => {
  test.each([undefined, null, '', 'Details'])('JSON description %p', (description) => {
    const source = {
      'schema:name': 'Example',
      'schema:isBasedOn': 'https://example.org/template',
      field: { '@value': 'data' },
      ...(description === undefined ? {} : { 'schema:description': description }),
    };
    const instance = CedarJsonReaders.getStrict().getTemplateInstanceReader().readFromString(JSON.stringify(source)).instance;
    const result = writer.getAsJsonNode(instance);
    const keys = Object.keys(result);
    expect(result['schema:description']).toBe(description ?? '');
    expect(keys.indexOf('schema:description')).toBe(keys.indexOf('schema:name') + 1);
  });

  // A null description is refused on read, as Java refuses it, so it has no order to keep.
  test.each(['', 'description: ""\n', 'description: "Details"\n'])('YAML description %p', (line) => {
    const instance = CedarYamlReaders.getStrict()
      .getTemplateInstanceReader()
      .readFromString(line + baseYaml).instance;
    const keys = Object.keys(writer.getAsJsonNode(instance));
    expect(keys.indexOf('schema:description')).toBe(keys.indexOf('schema:name') + 1);
  });

  test('an edited description is explicit even when absent on read', () => {
    let instance = CedarYamlReaders.getStrict().getTemplateInstanceReader().readFromString(baseYaml).instance;
    instance = ModelCopies.withChanges(instance, { schema_description: 'Added later' });
    const keys = Object.keys(writer.getAsJsonNode(instance));
    expect(keys.indexOf('schema:description')).toBe(keys.indexOf('schema:name') + 1);
  });
});
