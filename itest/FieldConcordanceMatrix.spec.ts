import { createHash } from 'node:crypto';
import { CedarReaders, CedarWriters, CedarFieldType, JsonNode } from '../src';
import {
  boundFields,
  fieldCase,
  fieldCases as cases,
  fieldInputs as inputs,
  fieldMatrixBytes as bytes,
  fieldMatrixLock as lock,
  INPUT_DOCUMENTS,
  InputScope,
} from './FieldConcordanceFixture';

const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();
const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();

it('pins Java fixture provenance and covers every TypeScript field type', () => {
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(lock.javaCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(cases).toHaveLength(lock.caseCount);
  expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
  const baseline = cases.filter((c) => c.feature === 'baseline');
  const covered = baseline.map((c) => jsonReaders.getTemplateFieldReader().readFromObject(c.json).field.cedarFieldType);
  expect(new Set(covered)).toEqual(new Set(CedarFieldType.values()));
});

for (const row of cases) {
  describe(row.id, () => {
    it('Java JSON → TS model → JSON preserves the entire field definition', () => {
      const field = jsonReaders.getTemplateFieldReader().readFromObject(row.json).field;
      expect(jsonWriters.getFieldWriterForField(field).getAsJsonNode(field)).toEqual(row.json);
    });
    it('Java template JSON → TS model → JSON preserves the field and deployment', () => {
      const template = jsonReaders.getTemplateReader().readFromObject(row.templateJson).template;
      expect(jsonWriters.getTemplateWriter().getAsJsonNode(template)).toEqual(row.templateJson);
    });
    it('Java element JSON → TS model → JSON preserves the field and deployment', () => {
      const element = jsonReaders.getTemplateElementReader().readFromObject(row.elementJson).element;
      expect(jsonWriters.getTemplateElementWriter().getAsJsonNode(element)).toEqual(row.elementJson);
    });
    for (const compact of [false, true]) {
      const yamlReaders = compact ? CedarReaders.yaml().getStrictForCompact() : CedarReaders.yaml().getStrict();
      const fieldYaml = compact ? row.compactYaml : row.yaml;
      const templateYaml = compact ? row.templateCompactYaml : row.templateYaml;
      const elementYaml = compact ? row.elementCompactYaml : row.elementYaml;
      it(`${compact ? 'compact' : 'full'} field YAML agrees and reader JSON follows the Java lifecycle policy`, () => {
        const original = jsonReaders.getTemplateFieldReader().readFromObject(row.json).field;
        const written = yamlWriters.getFieldWriterForField(original).getAsYamlString(original, compact);
        expect(written).toBe(fieldYaml);
        const read = yamlReaders.getTemplateFieldReader().readFromString(fieldYaml).field;
        const actual = jsonWriters.getFieldWriterForField(read).getAsJsonNode(read);
        expect(actual).toEqual(compact ? row.jsonFromCompactYaml : row.jsonFromYaml);
      });
      it(`${compact ? 'compact' : 'full'} template YAML agrees and reader JSON preserves deployment under the Java lifecycle policy`, () => {
        const original = jsonReaders.getTemplateReader().readFromObject(row.templateJson).template;
        const written = yamlWriters.getTemplateWriter().getAsYamlString(original, compact);
        expect(written).toBe(templateYaml);
        const read = yamlReaders.getTemplateReader().readFromString(templateYaml).template;
        const actual = jsonWriters.getTemplateWriter().getAsJsonNode(read);
        expect(actual).toEqual(compact ? row.templateJsonFromCompactYaml : row.templateJsonFromYaml);
      });
      it(`${compact ? 'compact' : 'full'} element YAML agrees and reader JSON preserves deployment under the Java lifecycle policy`, () => {
        const original = jsonReaders.getTemplateElementReader().readFromObject(row.elementJson).element;
        const written = yamlWriters.getTemplateElementWriter().getAsYamlString(original, compact);
        expect(written).toBe(elementYaml);
        const read = yamlReaders.getTemplateElementReader().readFromString(elementYaml).element;
        const actual = jsonWriters.getTemplateElementWriter().getAsJsonNode(read);
        expect(actual).toEqual(compact ? row.elementJsonFromCompactYaml : row.elementJsonFromYaml);
      });
    }
  });
}

/*
 * A bound field. Each document is compared as text, so the order of `identifier` and `constraint` is
 * held to Java's wherever a field states both.
 */
for (const row of boundFields) {
  describe(row.id, () => {
    for (const compact of [false, true]) {
      const readers = compact ? CedarReaders.yaml().getStrictForCompact() : yamlReaders;
      const form = compact ? 'compact' : 'full';
      it(`writes the ${form} field YAML Java writes, from JSON and from YAML`, () => {
        const yaml = compact ? row.compactYaml : row.yaml;
        for (const field of [
          jsonReaders.getTemplateFieldReader().readFromObject(row.json).field,
          readers.getTemplateFieldReader().readFromString(yaml).field,
        ])
          expect(yamlWriters.getFieldWriterForField(field).getAsYamlString(field, compact)).toBe(yaml);
      });
      it(`writes the ${form} template YAML Java writes, from JSON and from YAML`, () => {
        const yaml = compact ? row.templateCompactYaml : row.templateYaml;
        for (const template of [
          jsonReaders.getTemplateReader().readFromObject(row.templateJson).template,
          readers.getTemplateReader().readFromString(yaml).template,
        ])
          expect(yamlWriters.getTemplateWriter().getAsYamlString(template, compact)).toBe(yaml);
      });
      it(`writes the ${form} element YAML Java writes, from JSON and from YAML`, () => {
        const yaml = compact ? row.elementCompactYaml : row.elementYaml;
        for (const element of [
          jsonReaders.getTemplateElementReader().readFromObject(row.elementJson).element,
          readers.getTemplateElementReader().readFromString(yaml).element,
        ])
          expect(yamlWriters.getTemplateElementWriter().getAsYamlString(element, compact)).toBe(yaml);
      });
    }
    it('writes back the JSON Java writes', () => {
      const field = jsonReaders.getTemplateFieldReader().readFromObject(row.json).field;
      expect(jsonWriters.getFieldWriterForField(field).getAsJsonNode(field)).toEqual(row.json);
      const template = jsonReaders.getTemplateReader().readFromObject(row.templateJson).template;
      expect(jsonWriters.getTemplateWriter().getAsJsonNode(template)).toEqual(row.templateJson);
      const element = jsonReaders.getTemplateElementReader().readFromObject(row.elementJson).element;
      expect(jsonWriters.getTemplateElementWriter().getAsJsonNode(element)).toEqual(row.elementJson);
    });
  });
}

/*
 * A version stated in a form no writer produces. Java reads the string "latest" as it reads an absent
 * version, so both readers here must produce the documents of the case with none, and both writers
 * must then write what Java writes for it. Java refuses a version object that names no snapshot, and
 * so must both readers here.
 */
/**
 * Reads a document of an input's scope with the strict readers, JSON given as an object and YAML as
 * text, and writes it back with both writers.
 */
function readInput(scope: InputScope, source: JsonNode | string): { json: JsonNode; yaml: string } {
  if (scope === 'template') {
    const template =
      typeof source === 'string'
        ? yamlReaders.getTemplateReader().readFromString(source).template
        : jsonReaders.getTemplateReader().readFromObject(source).template;
    return {
      json: jsonWriters.getTemplateWriter().getAsJsonNode(template),
      yaml: yamlWriters.getTemplateWriter().getAsYamlString(template),
    };
  }
  if (scope === 'element') {
    const element =
      typeof source === 'string'
        ? yamlReaders.getTemplateElementReader().readFromString(source).element
        : jsonReaders.getTemplateElementReader().readFromObject(source).element;
    return {
      json: jsonWriters.getTemplateElementWriter().getAsJsonNode(element),
      yaml: yamlWriters.getTemplateElementWriter().getAsYamlString(element),
    };
  }
  const field =
    typeof source === 'string'
      ? yamlReaders.getTemplateFieldReader().readFromString(source).field
      : jsonReaders.getTemplateFieldReader().readFromObject(source).field;
  return {
    json: jsonWriters.getFieldWriterForField(field).getAsJsonNode(field),
    yaml: yamlWriters.getFieldWriterForField(field).getAsYamlString(field),
  };
}

for (const input of inputs) {
  describe(input.id, () => {
    const documents = INPUT_DOCUMENTS[input.scope];
    for (const format of ['json', 'yaml'] as const) {
      const source = format === 'json' ? input.json : input.yaml;
      if (source === undefined) continue;
      const reader = format === 'json' ? 'JSON' : 'YAML';
      if (input.refused) {
        it(`the ${reader} reader refuses it, as Java refuses it`, () => {
          const refusal = expect(() => readInput(input.scope, source));
          if (input.mentioning !== undefined) refusal.toThrow(input.mentioning);
          else refusal.toThrow();
        });
        continue;
      }
      it(`${reader} reads as Java reads it, and both writers write what Java writes`, () => {
        const expected = fieldCase(input.against);
        const written = readInput(input.scope, source);
        expect(written.json).toEqual(format === 'json' ? expected[documents.json] : expected[documents.jsonFromYaml]);
        expect(written.yaml).toBe(expected[documents.yaml]);
      });
    }
  });
}
