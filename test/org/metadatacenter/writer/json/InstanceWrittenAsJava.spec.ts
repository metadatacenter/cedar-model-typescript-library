import fs from 'node:fs';
import path from 'node:path';
import { CedarWriters, JsonTemplateInstanceReader } from '../../../../../src';

/**
 * Each source in `test/fixtures/java-written-instances` sits beside the document the Java library writes
 * for it, read by `JsonArtifactReader` and written by `JsonArtifactRenderer` with its `CustomPrettyPrinter`.
 * This library has to write the same document, byte for byte.
 */
const fixtures = path.resolve(__dirname, '../../../../fixtures/java-written-instances');

const read = (name: string): string => fs.readFileSync(path.join(fixtures, name), 'utf8');

const written = (name: string): string => {
  const instance = JsonTemplateInstanceReader.getStrict().readFromString(read(`${name}.json`)).instance;
  return CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance);
};

describe('an instance written as the Java library writes it', () => {
  // Java leaves out a name the instance does not have. It always writes the description, and writes
  // an absent provenance value as null. A stated null reads as no value, so the same rules apply.
  it.each([
    ['absent-name', 'an instance that states no name'],
    ['null-envelope', 'an instance that states its name, description, provenance and derivation as null'],
  ])('%s: %s', (name) => {
    expect(written(name)).toBe(read(`${name}-java.json`));
  });
});
