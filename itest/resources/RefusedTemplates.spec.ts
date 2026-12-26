import * as fs from 'node:fs';
import * as path from 'node:path';
import { JsonTemplateReader } from '../../src';
import { TestResource } from '../TestResource';
import { TestUtil } from '../TestUtil';
import { refusedTemplates, templateTestNumbers } from './generatedTestCases';

/**
 * A template the case generator leaves out of the corpus walks is one the readers refuse, for the
 * reason it lists, so the list cannot outlive its reason. The Java library pins the same templates and
 * the same words in `corpus-expected-rejections.json`.
 */
describe('templates both libraries refuse', () => {
  test.each(Object.entries(refusedTemplates))('template %s is refused: %s', (number, reason) => {
    const source = TestUtil.readReferenceJson(TestResource.template(Number(number)));
    expect(() => JsonTemplateReader.getStrict().readFromString(source)).toThrow(reason);
    expect(() => JsonTemplateReader.getFebruary2024().readFromString(source)).toThrow(reason);
  });

  test('every other numbered template stays in the corpus walks', () => {
    const directory = path.join(__dirname, '..', '..', 'cedar-test-artifacts', 'artifacts', 'templates');
    const present = fs.readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    expect(templateTestNumbers.length + Object.keys(refusedTemplates).length).toBe(present.length);
  });
});
