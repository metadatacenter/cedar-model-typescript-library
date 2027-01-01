import fs from 'node:fs';
import path from 'node:path';
import {
  CedarWriters,
  InstanceInflater,
  InstanceTemplateDisagreement,
  JsonTemplateInstanceReader,
  JsonTemplateReader,
  TemplateInstance,
  YamlTemplateInstanceReader,
} from '../../../../../src';

/**
 * Each source in `test/fixtures/java-written-instances` sits beside the documents the Java library writes
 * for it: read by `JsonArtifactReader`, written as JSON by `JsonArtifactRenderer` with its
 * `CustomPrettyPrinter`, and written as YAML by `YamlSerializer`. An instance completed against a
 * template is completed by `InstanceInflater`, and a YAML source is read by `YamlArtifactReader`. This
 * library has to write the same documents, byte for byte.
 */
const fixtures = path.resolve(__dirname, '../../../../fixtures/java-written-instances');

const read = (name: string): string => fs.readFileSync(path.join(fixtures, name), 'utf8');

const instanceOf = (name: string): TemplateInstance => JsonTemplateInstanceReader.getStrict().readFromString(read(`${name}.json`)).instance;

const json = (instance: TemplateInstance): string => CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance);

const yaml = (instance: TemplateInstance): string => CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instance);

const templateOf = (name: string) => JsonTemplateReader.getStrict().readFromString(read(name)).template;

describe('an instance written as the Java library writes it', () => {
  // Java leaves out a name the instance does not have. It always writes the description, and writes
  // an absent provenance value as null. A stated null reads as no value, so the same rules apply.
  it.each([
    ['absent-name', 'an instance that states no name'],
    ['null-envelope', 'an instance that states its name, description, provenance and derivation as null'],
  ])('%s: %s', (name) => {
    expect(json(instanceOf(name))).toBe(read(`${name}-java.json`));
  });

  // Java reads a child stated as null as no child, and keeps the child's @context entry.
  it('null-child: an instance that states a child as null', () => {
    const instance = instanceOf('null-child');
    expect(instance.dataContainer.values).not.toHaveProperty('Site');
    expect(json(instance)).toBe(read('null-child-java.json'));
  });

  // A template instance requires its description, and Java writes it with the name, as "" where the
  // source states none. The YAML form leaves out an empty description, so an instance read from it is
  // written as the same document as one read from JSON, whether that JSON states the description empty
  // or leaves it out.
  describe('an instance with an empty description', () => {
    it.each([
      ['read from YAML', () => YamlTemplateInstanceReader.getStrict().readFromString(read('empty-description.yaml')).instance],
      ['read from JSON that leaves it out', () => instanceOf('empty-description')],
      [
        'read from JSON that states it empty',
        () => {
          const document = JSON.parse(read('empty-description.json'));
          document['schema:description'] = '';
          return JsonTemplateInstanceReader.getStrict().readFromString(JSON.stringify(document)).instance;
        },
      ],
    ])('is written with the description beside the name when %s', (_source, instance) => {
      expect(json(instance())).toBe(read('empty-description-java.json'));
    });
  });

  // A JavaScript object lists an array-index key, such as `51`, first. The instance holds such keys among
  // its children and its `@context`, in a nested element's children and `@context`, and as the names of
  // an attribute-value field's attributes, each after a key that is not one. Java keeps the order the
  // document states in every one of them.
  describe('an instance whose keys include array-index keys', () => {
    it('is written as JSON in the order its document states', () => {
      expect(json(instanceOf('number-like-keys'))).toBe(read('number-like-keys-java.json'));
    });

    it.each([
      [false, 'number-like-keys-java.yaml'],
      [true, 'number-like-keys-java.compact.yaml'],
    ])('is written as YAML in the same order, compact: %s', (compact, expected) => {
      const yaml = CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
      expect(yaml.getAsYamlString(instanceOf('number-like-keys'), compact)).toBe(read(expected));
    });
  });

  // Completion orders the children as the template does and adds each missing mapping after those the
  // instance states, in the template's order. The template names `Textfield`, then `51`, and the instance
  // holds only `Textfield`.
  describe('an instance completed against a template with an array-index child', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('number-like-child-template.json')).template;

    it('is written in the template order when completed in place', () => {
      expect(json(InstanceInflater.inflate(instanceOf('number-like-child'), template))).toBe(read('number-like-child-java-inflated.json'));
    });

    it('is written in the template order when completed as a copy', () => {
      expect(json(InstanceInflater.inflated(instanceOf('number-like-child'), template))).toBe(read('number-like-child-java-inflated.json'));
    });
  });

  // Completion keeps each property IRI the instance states, even one the template gives another value,
  // and adds the template's only for a child the instance does not map. The instance maps `Disease`, the
  // element `Site`'s `Street` and the first `Visits` occurrence's `Species` to IRIs of its own, and omits
  // `Note` and the second occurrence's `Species`.
  describe('an instance that maps children to property IRIs other than its template gives', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('disease-visits-template.json')).template;

    it('is written with its own IRIs', () => {
      expect(json(instanceOf('own-property-iris'))).toBe(read('own-property-iris-java.json'));
    });

    it('keeps its own IRIs when completed in place', () => {
      expect(json(InstanceInflater.inflate(instanceOf('own-property-iris'), template))).toBe(read('own-property-iris-java-inflated.json'));
    });

    it('keeps its own IRIs when completed as a copy', () => {
      expect(json(InstanceInflater.inflated(instanceOf('own-property-iris'), template))).toBe(read('own-property-iris-java-inflated.json'));
    });
  });

  // An element occurrence's `@context` may state standard prefixes, such as `pav`, beside its children's
  // IRIs, and Java writes each one again where the document states it. The element `Site` states `pav`
  // before `Street` and `oslc` after it, the first `Visits` occurrence states `schema` and `pav`, and the
  // second states only `skos`.
  describe('an instance whose element occurrences state standard prefixes', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('disease-visits-template.json')).template;

    it('is written with those prefixes', () => {
      expect(json(instanceOf('element-prefixes'))).toBe(read('element-prefixes-java.json'));
    });

    it('keeps those prefixes when completed in place', () => {
      expect(json(InstanceInflater.inflate(instanceOf('element-prefixes'), template))).toBe(read('element-prefixes-java-inflated.json'));
    });

    it('keeps those prefixes when completed as a copy', () => {
      expect(json(InstanceInflater.inflated(instanceOf('element-prefixes'), template))).toBe(read('element-prefixes-java-inflated.json'));
    });
  });

  // A standard prefix can also name a child. The element `E` declares a child `pav` with an IRI of its
  // own, and the occurrence states `pav` for its namespace but holds no child of that name, so the entry
  // maps no child and the template's IRI replaces it where it stands.
  describe('an element occurrence that states a standard prefix its template names a child after', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('prefix-named-child-template.json')).template;

    it('takes the template IRI in place of the namespace when completed in place', () => {
      expect(json(InstanceInflater.inflate(instanceOf('prefix-named-child'), template))).toBe(
        read('prefix-named-child-java-inflated.json'),
      );
    });

    it('takes the template IRI in place of the namespace when completed as a copy', () => {
      expect(json(InstanceInflater.inflated(instanceOf('prefix-named-child'), template))).toBe(
        read('prefix-named-child-java-inflated.json'),
      );
    });
  });

  // An empty list names no kind, and a repeated element with no occurrences is written as one, which its
  // template accepts. Java completes it as an empty list of elements.
  describe('an instance that holds a repeated element as an empty list', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('disease-visits-template.json')).template;

    it('is completed as Java completes it', () => {
      expect(json(InstanceInflater.inflated(instanceOf('empty-repeated-element'), template))).toBe(
        read('empty-repeated-element-java-inflated.json'),
      );
    });
  });

  // A child held as another kind than its template declares is refused, by both libraries, with the same
  // message.
  describe('an instance that holds a child as another kind than its template declares', () => {
    const template = JsonTemplateReader.getStrict().readFromString(read('disease-visits-template.json')).template;
    const holding = (name: string, value: unknown): TemplateInstance => {
      const document = JSON.parse(read('own-property-iris.json'));
      document[name] = value;
      return JsonTemplateInstanceReader.getStrict().readFromString(JSON.stringify(document)).instance;
    };

    it.each([
      ['Disease', [{ '@id': 'http://purl.obolibrary.org/obo/DOID_9352' }], 'a single field', 'a list of fields'],
      ['Site', { '@value': 'Main Street' }, 'a single element', 'a single field'],
      ['Visits', { '@context': {}, '@id': null }, 'a list of elements', 'a single element'],
      ['Visits', [{ '@value': 'first' }], 'a list of elements', 'a list of fields'],
    ])('refuses %s held as %j, as Java refuses it', (name, value, declared, held) => {
      const message = `the instance and its template disagree about child ${name}: the template declares ${declared} and the instance holds ${held}`;
      expect(() => InstanceInflater.inflate(holding(name, value), template)).toThrow(new InstanceTemplateDisagreement(message));
      expect(() => InstanceInflater.inflated(holding(name, value), template)).toThrow(message);
    });
  });

  // Completion leaves a child the template does not name where it is, ahead of the children the template
  // orders, in the order the document gives them. The instance states `Extra` and the attribute `Colour`
  // before the template's children, the attribute-value field `Extras` that names `Colour` after `Note`,
  // and `Trailer` last, and the element `Site` states `Floor` after `Street`.
  describe('an instance with children its template does not name', () => {
    const template = templateOf('disease-visits-template.json');

    it('is written in the order its document states', () => {
      expect(json(instanceOf('unnamed-children'))).toBe(read('unnamed-children-java.json'));
      expect(yaml(instanceOf('unnamed-children'))).toBe(read('unnamed-children-java.yaml'));
    });

    it('keeps those children first when completed in place', () => {
      expect(json(InstanceInflater.inflate(instanceOf('unnamed-children'), template))).toBe(read('unnamed-children-java-inflated.json'));
      expect(yaml(InstanceInflater.inflate(instanceOf('unnamed-children'), template))).toBe(read('unnamed-children-java-inflated.yaml'));
    });

    it('keeps those children first when completed as a copy', () => {
      expect(json(InstanceInflater.inflated(instanceOf('unnamed-children'), template))).toBe(read('unnamed-children-java-inflated.json'));
    });

    // The YAML form holds the attribute-value field and its attributes under `attributeGroups`, after the children.
    it('keeps those children first when read from YAML and completed', () => {
      const instance = YamlTemplateInstanceReader.getStrict().readFromString(read('unnamed-children-java.yaml')).instance;
      expect(json(InstanceInflater.inflate(instance, template))).toBe(read('unnamed-children-java-yaml-inflated.json'));
    });
  });

  // A YAML document states its keys in an order that a JavaScript object loses for an array-index key, so
  // the reader keeps it by record, as Java's reader keeps it. The children, an element's children, an
  // attribute-value field named `8` and its attributes each place such a key after one that is not one.
  describe('an instance read from YAML whose keys include array-index keys', () => {
    const fromYaml = (name: string): TemplateInstance => YamlTemplateInstanceReader.getStrict().readFromString(read(name)).instance;

    it('is written as JSON and YAML in the order its document states', () => {
      expect(json(fromYaml('number-like-keys-java.yaml'))).toBe(read('number-like-keys-java-from-yaml.json'));
      expect(yaml(fromYaml('number-like-keys-java.yaml'))).toBe(read('number-like-keys-java.yaml'));
      expect(json(fromYaml('number-like-yaml-children.yaml'))).toBe(read('number-like-yaml-children-java.json'));
      expect(yaml(fromYaml('number-like-yaml-children.yaml'))).toBe(read('number-like-yaml-children-java.yaml'));
    });

    it('is written in the template order, after the children the template does not name, when completed', () => {
      const template = templateOf('number-like-child-template.json');
      const completed = () => InstanceInflater.inflate(fromYaml('number-like-yaml-children.yaml'), template);
      expect(json(completed())).toBe(read('number-like-yaml-children-java-inflated.json'));
      expect(yaml(completed())).toBe(read('number-like-yaml-children-java-inflated.yaml'));
    });
  });

  // The YAML writer places an attribute-value field under `attributeGroups` by its own name, however that
  // name is spelled, and keeps the order of its attributes.
  it('writes an attribute-value field named like an array index as YAML where Java writes it', () => {
    const writer = CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
    expect(writer.getAsYamlString(instanceOf('number-like-group'))).toBe(read('number-like-group-java.yaml'));
    expect(writer.getAsYamlString(instanceOf('number-like-group'), true)).toBe(read('number-like-group-java.compact.yaml'));
    const template = templateOf('number-like-child-template.json');
    expect(yaml(InstanceInflater.inflate(instanceOf('number-like-group'), template))).toBe(read('number-like-group-java-inflated.yaml'));
  });

  // A static field is not a property of the instance, so completion leaves a value the instance states for
  // one where it is, among the children the template does not name.
  it('keeps a static field value an instance states where it is when completed', () => {
    const template = templateOf('static-field-template.json');
    expect(json(InstanceInflater.inflate(instanceOf('static-field-value'), template))).toBe(read('static-field-value-java-inflated.json'));
    expect(json(InstanceInflater.inflated(instanceOf('static-field-value'), template))).toBe(read('static-field-value-java-inflated.json'));
  });
});
