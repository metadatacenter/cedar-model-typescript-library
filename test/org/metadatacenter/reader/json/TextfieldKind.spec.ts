import { CedarBuilders, CedarWriters, JsonNode, JsonTemplateFieldReader } from '../../../../../src';
import { ControlledTermFieldImpl } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/ControlledTermFieldImpl';
import { TextFieldImpl } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/textfield/TextFieldImpl';

/**
 * Whether a JSON textfield is literal text or a controlled-term field.
 *
 * Both are written with the input type `textfield`. The Java library makes one a controlled-term field
 * when it states any term constraint: ontologies, value sets, classes or branches, each on its own. A
 * field with no constraint is still a controlled-term field when its instance schema takes an IRI and
 * no literal, since that is how one is written before a vocabulary is chosen. Actions alone modify a
 * selection and constrain nothing. Every test here stated all four lists or none, so a reader that
 * looked at only one of them passed.
 */

const field = CedarBuilders.textFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000001')
  .withSchemaName('Sample')
  .withSchemaDescription('d')
  .build();

const literal = (): JsonNode =>
  JSON.parse(JSON.stringify(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field)));

const read = (json: JsonNode) => JsonTemplateFieldReader.getStrict().readFromString(JSON.stringify(json)).field;

const ENTRY: Record<string, JsonNode> = {
  ontologies: { uri: 'https://data.bioontology.org/ontologies/DOID', acronym: 'DOID', name: 'Human Disease Ontology', numTerms: 5 },
  valueSets: { uri: 'https://example.org/value-sets/colours', vsCollection: 'VS', name: 'Colours', numTerms: 4 },
  classes: { uri: 'http://purl.obolibrary.org/obo/DOID_4', prefLabel: 'disease', type: 'OntologyClass', label: 'disease', source: 'DOID' },
  branches: {
    uri: 'http://purl.obolibrary.org/obo/DOID_4',
    source: 'Human Disease Ontology',
    acronym: 'DOID',
    name: 'disease',
    maxDepth: 3,
  },
};

describe('a textfield', () => {
  test('written as literal text reads as a text field', () => {
    expect(Object.keys(literal().properties as JsonNode)).toContain('@value');
    expect(read(literal())).toBeInstanceOf(TextFieldImpl);
  });

  test.each(Object.keys(ENTRY))('stating only %s reads as a controlled-term field, as Java reads it', (list) => {
    const json = literal();
    (json._valueConstraints as JsonNode)[list] = [ENTRY[list]];
    expect(read(json)).toBeInstanceOf(ControlledTermFieldImpl);
  });

  test.each(Object.keys(ENTRY))('stating an empty %s list reads as a text field', (list) => {
    const json = literal();
    (json._valueConstraints as JsonNode)[list] = [];
    expect(read(json)).toBeInstanceOf(TextFieldImpl);
  });

  test('stating no constraint and taking an IRI reads as a controlled-term field', () => {
    const unconstrained = CedarBuilders.controlledTermFieldBuilder()
      .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000002')
      .withSchemaName('Term')
      .withSchemaDescription('d')
      .build();
    const json: JsonNode = JSON.parse(
      JSON.stringify(CedarWriters.json().getStrict().getFieldWriterForField(unconstrained).getAsJsonNode(unconstrained)),
    );
    const properties = Object.keys(json.properties as JsonNode);
    expect(properties).toContain('@id');
    expect(properties).not.toContain('@value');
    expect(read(json)).toBeInstanceOf(ControlledTermFieldImpl);
  });

  test('stating only actions reads as a text field', () => {
    const json = literal();
    (json._valueConstraints as JsonNode).actions = [];
    expect(read(json)).toBeInstanceOf(TextFieldImpl);
  });
});
