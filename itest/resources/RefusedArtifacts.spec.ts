import * as fs from 'node:fs';
import * as path from 'node:path';
import { JsonTemplateFieldReader, JsonTemplateReader } from '../../src';
import { TestResource } from '../TestResource';
import { TestUtil } from '../TestUtil';
import { fieldTestNumbers, refusedFields, refusedTemplates, templateTestNumbers } from './generatedTestCases';

/** The numbered folders of one kind in the shared corpus. */
const present = (kind: string) =>
  fs
    .readdirSync(path.join(__dirname, '..', '..', 'cedar-test-artifacts', 'artifacts', kind), { withFileTypes: true })
    .filter((entry) => entry.isDirectory());

/**
 * An artifact the case generator leaves out of the corpus walks is one the strict readers refuse, for the
 * reason it lists, so the list cannot outlive its reason. The Java library pins the same artifacts in
 * `corpus-expected-rejections.json`.
 */
describe('artifacts both libraries refuse', () => {
  test.each(Object.entries(refusedFields))('field %s is refused: %s', (number, reason) => {
    const source = TestUtil.readReferenceJson(TestResource.field(Number(number)));
    expect(() => JsonTemplateFieldReader.getStrict().readFromString(source)).toThrow(reason);
  });

  test.each(Object.entries(refusedTemplates))('template %s is refused: %s', (number, reason) => {
    const source = TestUtil.readReferenceJson(TestResource.template(Number(number)));
    expect(() => JsonTemplateReader.getStrict().readFromString(source)).toThrow(reason);
  });

  test('every other numbered field and template stays in the corpus walks', () => {
    expect(fieldTestNumbers.length + Object.keys(refusedFields).length).toBe(present('fields').length);
    expect(templateTestNumbers.length + Object.keys(refusedTemplates).length).toBe(present('templates').length);
  });
});
