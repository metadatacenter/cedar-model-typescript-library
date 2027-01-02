import { YamlTemplateReader } from '../../../../../src/org/metadatacenter/io/reader/yaml/YamlTemplateReader';
import { YamlTemplateFieldReader } from '../../../../../src/org/metadatacenter/io/reader/yaml/YamlTemplateFieldReader';
import { YamlTemplateInstanceReader } from '../../../../../src/org/metadatacenter/io/reader/yaml/YamlTemplateInstanceReader';
import { AbstractDynamicChildDeploymentInfo } from '../../../../../src/org/metadatacenter/model/cedar/deployment/AbstractDynamicChildDeploymentInfo';
import { InstanceDataAttributeValueField } from '../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataAttributeValueField';
import { InstanceDataContainer } from '../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataLinkAtom } from '../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataLinkAtom';
import { InstanceDataStringAtom } from '../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataStringAtom';

/**
 * A key the YAML form does not have is refused with its path, where it used to be dropped, as the
 * Java library's reader refuses it.
 *
 * The same mistake in JSON is refused by the validator, so a misspelled `descripton:` was the one edit
 * that could reach the repository without its value and without a word. A key is also refused where
 * the form has it only for another type: a unit is a numeric field's, and a text field stating one
 * would otherwise have it read and lost. The keys a document chooses itself stay open: children,
 * annotations, and the attributes of an attribute-value group.
 */
const TEMPLATE = `type: template
name: "T"
modelVersion: 1.6.0
children:
  - key: "Title"
    type: text-field
    name: "Title"
    modelVersion: 1.6.0
    configuration:
      propertyIri: "https://example.org/properties/title"
      required: true
  - key: "Block"
    type: element
    name: "Block"
    modelVersion: 1.6.0
    configuration:
      propertyIri: "https://example.org/properties/block"
    children:
      - key: "Inner"
        type: text-field
        name: "Inner"
        modelVersion: 1.6.0
        configuration:
          propertyIri: "https://example.org/properties/inner"
`;

const INSTANCE = `type: instance
name: "Instance"
isBasedOn: "https://repo.metadatacenter.org/templates/t1"
children:
  Title:
    value: "A title"
  Block:
    id: "https://repo.metadatacenter.org/template-element-instances/e1"
    children:
      Inner:
        value: "x"
      More:
        Weight:
          value: "3"
  Extra:
    Colour:
      value: "red"
`;

const template = (yaml: string) => YamlTemplateReader.getStrict().readFromString(yaml).template;
const instance = (yaml: string) => YamlTemplateInstanceReader.getStrict().readFromString(yaml).instance;
const refusal = (key: string, location: string) => `Unknown key "${key}" at ${location}; it is not part of this artifact's YAML form.`;

describe('a YAML key the form does not have', () => {
  test('is absent from the documents as written, which read', () => {
    const title = template(TEMPLATE).getChildInfo('Title');
    expect(title).toBeInstanceOf(AbstractDynamicChildDeploymentInfo);
    expect(title instanceof AbstractDynamicChildDeploymentInfo && title.requiredValue).toBe(true);
    const values = instance(INSTANCE).dataContainer.values;
    expect(((values['Extra'] as InstanceDataAttributeValueField).values['Colour'] as InstanceDataStringAtom).value).toBe('red');
    const block = values['Block'] as InstanceDataContainer;
    expect(((block.values['More'] as InstanceDataAttributeValueField).values['Weight'] as InstanceDataStringAtom).value).toBe('3');
  });

  test('is refused where a template states it', () => {
    expect(() => template(TEMPLATE.replace('name: "T"\n', 'name: "T"\ndescripton: "lost"\n'))).toThrow(
      refusal('descripton', '/descripton'),
    );
  });

  test("is refused where a child's configuration states it", () => {
    expect(() => template(TEMPLATE.replace('required: true', 'requird: true'))).toThrow(
      refusal('requird', '/children/Title/configuration/requird'),
    );
  });

  test('is refused where a child inside an element states it', () => {
    expect(() => template(TEMPLATE.replace('name: "Inner"\n', 'name: "Inner"\n        labl: "x"\n'))).toThrow(
      refusal('labl', '/children/Block/children/Inner/labl'),
    );
  });

  test("is refused where the form has it only for another field type, as a numeric field's unit on a text field", () => {
    expect(() => template(TEMPLATE.replace('name: "Inner"\n', 'name: "Inner"\n        unit: "cm"\n'))).toThrow(
      refusal('unit', '/children/Block/children/Inner/unit'),
    );
  });

  test("is refused where a standalone field states it, and a field's own settings read", () => {
    const field = (body: string) =>
      YamlTemplateFieldReader.getStrict().readFromString(`type: text-field\nname: "F"\nmodelVersion: 1.6.0\n${body}`).field;
    expect(field('hidden: true\n').hidden).toBe(true);
    expect(() => field('hiden: true\n')).toThrow(refusal('hiden', '/hiden'));
  });

  // A configuration is what a parent says of its child, so a field written on its own has none.
  test.each(['configuration:\n  required: true\n', 'required: true\n', 'recommended: true\n'])(
    'is refused where a field written on its own states a requirement, %j',
    (body: string) => {
      const field = () => YamlTemplateFieldReader.getStrict().readFromString(`type: text-field\nname: "F"\nmodelVersion: 1.6.0\n${body}`);
      const key = body.slice(0, body.indexOf(':'));
      expect(field).toThrow(refusal(key, `/${key}`));
    },
  );

  test.each(['multiple: true', 'minItems: 1', 'maxItems: 4'])(
    'is refused where a field written on its own states a bound, %s, which only a parent states',
    (bound: string) => {
      const field = (body: string) =>
        YamlTemplateFieldReader.getStrict().readFromString(`type: text-field\nname: "F"\nmodelVersion: 1.6.0\n${body}`).field;
      expect(() => field(`configuration:\n  ${bound}\n`)).toThrow(refusal('configuration', '/configuration'));
    },
  );

  test('is refused where a child of another model version states its version', () => {
    expect(() => template(TEMPLATE.replace(/(key: "Title"[\s\S]*?modelVersion: )\S+/, '$11.0.0'))).toThrow(
      'Invalid modelVersion "1.0.0" at /children/Title/modelVersion.',
    );
  });

  test("is refused where a scalar sits beside an instance's children", () => {
    expect(() => instance(`${INSTANCE}bogusKey: 1\n`)).toThrow(refusal('bogusKey', '/bogusKey'));
  });

  test("is refused where a field's value states it", () => {
    expect(() => instance(INSTANCE.replace('value: "A title"\n', 'value: "A title"\n    labl: "x"\n'))).toThrow(
      refusal('labl', '/children/Title/labl'),
    );
  });

  test('is refused where an attribute states it', () => {
    expect(() => instance(INSTANCE.replace('value: "red"', 'valu: "red"'))).toThrow(refusal('valu', '/children/Extra/Colour/valu'));
    expect(() => instance(INSTANCE.replace('value: "3"', 'valu: "3"'))).toThrow(
      refusal('valu', '/children/Block/children/More/Weight/valu'),
    );
  });

  test("is refused where a scalar sits beside an element's children", () => {
    expect(() => instance(INSTANCE.replace('    children:\n', '    labl: "x"\n    children:\n'))).toThrow(
      refusal('labl', '/children/Block/labl'),
    );
  });

  // A checkbox field, a multiple-choice list and an attribute-value field always take several answers,
  // so a parent states their bounds and no `multiple`.
  test.each(
    ['checkbox-field', 'multi-select-list-field', 'attribute-value-field'].flatMap((type) =>
      [true, false].map((multiple) => [type, multiple]),
    ),
  )('is refused where the configuration of a %s states multiple: %s', (type, multiple) => {
    const child = (configuration: string) =>
      `type: template\nname: "T"\nmodelVersion: 1.6.0\nchildren:\n  - key: "C"\n    type: ${type}\n    name: "C"\n    modelVersion: 1.6.0\n` +
      `    configuration:\n${type === 'attribute-value-field' ? '' : '      propertyIri: "https://example.org/c"\n'}${configuration}`;
    expect(() => template(child('      minItems: 0\n'))).not.toThrow();
    expect(() => template(child(`      multiple: ${multiple}\n`))).toThrow(refusal('multiple', '/children/C/configuration/multiple'));
  });

  test('is refused where the configuration of a static field states a property IRI, since it has no answer', () => {
    const child = (configuration: string) =>
      `type: template\nname: "T"\nmodelVersion: 1.6.0\nchildren:\n  - key: "S"\n    type: static-section-break\n    name: "S"\n` +
      `    modelVersion: 1.6.0\n    configuration:\n${configuration}`;
    expect(() => template(child('      hidden: true\n'))).not.toThrow();
    expect(() => template(child('      propertyIri: "https://example.org/s"\n'))).toThrow(
      refusal('propertyIri', '/children/S/configuration/propertyIri'),
    );
  });

  test.each([
    ['xsd:date', 'year'],
    ['xsd:date', 'month'],
    ['xsd:date', 'day'],
  ])('is refused where a temporal field of %s to the %s states a time format', (datatype, granularity) => {
    const field = (body: string) =>
      YamlTemplateFieldReader.getStrict().readFromString(`type: temporal-field\nname: "F"\nmodelVersion: 1.6.0\n${body}`).field;
    const day = `datatype: ${datatype}\ngranularity: ${granularity}\n`;
    expect(() => field(day)).not.toThrow();
    expect(() => field(`${day}inputTimeFormat: 24h\n`)).toThrow(refusal('inputTimeFormat', '/inputTimeFormat'));
    expect(() => field('datatype: xsd:dateTime\ngranularity: minute\ninputTimeFormat: 24h\n')).not.toThrow();
  });

  test.each([
    ['a template instance', `${INSTANCE}Group:\n  a:\n    value: "x"\n`, '/Group'],
    [
      'an element inside one',
      INSTANCE.replace('    children:\n', '    Group:\n      a:\n        value: "x"\n    children:\n'),
      '/children/Block/Group',
    ],
  ])('is refused where a group is beside the children of %s', (_where, yaml, location) => {
    expect(() => instance(yaml)).toThrow(`Unknown key "Group" at ${location}; it is not part of this artifact's YAML form.`);
  });

  // `children` or `type` makes a mapping an element occurrence, any other key an answer has makes it an
  // answer, and a mapping with none of them is an attribute-value group.
  test('is judged by what the mapping that holds it is', () => {
    const kinds = instance(
      'type: instance\nname: "Kinds"\nisBasedOn: "https://example.org/t"\nchildren:\n' +
        '  children:\n    Colour:\n      value: "red"\n  Stub:\n    type: element-instance\n' +
        '  Term:\n    id: "https://example.org/terms/1"\n  type:\n    Weight:\n      value: "3"\n',
    ).dataContainer.values;
    expect(kinds['children']).toBeInstanceOf(InstanceDataAttributeValueField);
    expect(kinds['type']).toBeInstanceOf(InstanceDataAttributeValueField);
    expect(kinds['Stub']).toBeInstanceOf(InstanceDataContainer);
    expect(kinds['Term']).toBeInstanceOf(InstanceDataLinkAtom);
  });

  test.each([
    [
      'a misspelled answer key',
      'value: "A title"',
      'valeu: "A title"',
      'Expected a mapping for the attribute "valeu" of an attribute-value group, not a string at /children/Title/valeu.',
    ],
    [
      'an answer that states a field type',
      'value: "A title"',
      'value: "A title"\n    type: "text-field"',
      'Invalid type "text-field" at /children/Title/type',
    ],
    [
      'a group in a list',
      '  Extra:\n    Colour:\n      value: "red"\n',
      '  Extra:\n  - Colour:\n      value: "red"\n',
      'A list holds answers or element occurrences, and the entry at /children/Extra/0 is neither',
    ],
    [
      'a group after an answer in a list',
      '  Extra:\n    Colour:\n      value: "red"\n',
      '  Extra:\n  - value: "red"\n  - Colour:\n      value: "red"\n',
      'A list holds answers or element occurrences, and the entry at /children/Extra/1 is neither',
    ],
  ])('is refused where it leaves %s', (_what, from, to, message) => {
    expect(INSTANCE).toContain(from);
    expect(() => instance(INSTANCE.replace(from, to))).toThrow(message);
  });

  test("is never an attribute's name, which the document chooses", () => {
    const values = instance(INSTANCE.replace('Colour:', 'descripton:')).dataContainer.values;
    expect(Object.keys((values['Extra'] as InstanceDataAttributeValueField).values)).toEqual(['descripton']);
  });
});
