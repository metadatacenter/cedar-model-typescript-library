import fs from 'node:fs';
import path from 'node:path';
import { CedarWriters, InstanceInflater, JsonTemplateInstanceReader, JsonTemplateReader, TemplateInstance } from '../../../../../src';

/**
 * Each source in `test/fixtures/java-written-instances` sits beside the documents the Java library writes
 * for it: read by `JsonArtifactReader`, written as JSON by `JsonArtifactRenderer` with its
 * `CustomPrettyPrinter`, and written as YAML by `YamlSerializer`. This library has to write the same
 * documents, byte for byte.
 */
const fixtures = path.resolve(__dirname, '../../../../fixtures/java-written-instances');

const read = (name: string): string => fs.readFileSync(path.join(fixtures, name), 'utf8');

const instanceOf = (name: string): TemplateInstance => JsonTemplateInstanceReader.getStrict().readFromString(read(`${name}.json`)).instance;

const json = (instance: TemplateInstance): string => CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance);

describe('an instance written as the Java library writes it', () => {
  // Java leaves out a name the instance does not have. It always writes the description, and writes
  // an absent provenance value as null. A stated null reads as no value, so the same rules apply.
  it.each([
    ['absent-name', 'an instance that states no name'],
    ['null-envelope', 'an instance that states its name, description, provenance and derivation as null'],
  ])('%s: %s', (name) => {
    expect(json(instanceOf(name))).toBe(read(`${name}-java.json`));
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
});
