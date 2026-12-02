import fs from 'node:fs';
import path from 'node:path';
import {
  CedarWriters,
  JsonElementInstanceReader,
  JsonTemplateElementReader,
  JsonTemplateFieldReader,
  JsonTemplateInstanceReader,
  JsonTemplateReader,
} from '../../src';
import { TestResource } from '../TestResource';
import { TestUtil } from '../TestUtil';
import { ceeSuiteInstanceAsStored, ceeSuiteInstanceResources, ceeSuiteTemplateResources } from './ceeSuiteCases';
import {
  elementInstanceTestNumbers,
  elementTestNumbers,
  fieldTestNumbers,
  instanceTestNumbers,
  templateTestNumbers,
} from './generatedTestCases';

/**
 * The parity gate holds each committed `-generated-ts-model-lib` fixture to the document the Java library
 * writes for the same source. It compares files on disk, which a test of the writers never reads. Here
 * the writers' own output, written in memory, has to equal those fixtures in all three forms: JSON with
 * its key order, and full and compact YAML byte for byte.
 */
type Written = { json: string; yaml: string; compact: string };

const json = CedarWriters.json().getStrict();
const yaml = CedarWriters.yaml().getStrict();

function writeField(source: string): Written {
  const field = JsonTemplateFieldReader.getStrict().readFromString(source).field;
  const writer = yaml.getFieldWriterForField(field);
  return {
    json: json.getFieldWriterForField(field).getAsJsonString(field),
    yaml: writer.getAsYamlString(field),
    compact: writer.getAsYamlString(field, true),
  };
}

function writeElement(source: string): Written {
  const element = JsonTemplateElementReader.getStrict().readFromString(source).element;
  const writer = yaml.getTemplateElementWriter();
  return {
    json: json.getTemplateElementWriter().getAsJsonString(element),
    yaml: writer.getAsYamlString(element),
    compact: writer.getAsYamlString(element, true),
  };
}

function writeTemplate(source: string): Written {
  const template = JsonTemplateReader.getStrict().readFromString(source).template;
  const writer = yaml.getTemplateWriter();
  return {
    json: json.getTemplateWriter().getAsJsonString(template),
    yaml: writer.getAsYamlString(template),
    compact: writer.getAsYamlString(template, true),
  };
}

function writeInstance(source: string): Written {
  const instance = JsonTemplateInstanceReader.getStrict().readFromString(source).instance;
  const writer = yaml.getTemplateInstanceWriter();
  return {
    json: json.getTemplateInstanceWriter().getAsJsonString(instance),
    yaml: writer.getAsYamlString(instance),
    compact: writer.getAsYamlString(instance, true),
  };
}

function writeElementInstance(source: string): Written {
  const instance = JsonElementInstanceReader.getStrict().readFromString(source).instance;
  const writer = yaml.getElementInstanceWriter();
  return {
    json: json.getElementInstanceWriter().getAsJsonString(instance),
    yaml: writer.getAsYamlString(instance),
    compact: writer.getAsYamlString(instance, true),
  };
}

const cases: [string, TestResource, () => string, (source: string) => Written][] = [
  ...fieldTestNumbers.map(
    (n) => [`field ${n}`, TestResource.field(n), () => TestUtil.readReferenceJson(TestResource.field(n)), writeField] as const,
  ),
  ...elementTestNumbers.map(
    (n) => [`element ${n}`, TestResource.element(n), () => TestUtil.readReferenceJson(TestResource.element(n)), writeElement] as const,
  ),
  ...templateTestNumbers.map(
    (n) => [`template ${n}`, TestResource.template(n), () => TestUtil.readReferenceJson(TestResource.template(n)), writeTemplate] as const,
  ),
  ...instanceTestNumbers.map(
    (n) => [`instance ${n}`, TestResource.instance(n), () => TestUtil.readReferenceJson(TestResource.instance(n)), writeInstance] as const,
  ),
  ...elementInstanceTestNumbers.map(
    (n) =>
      [
        `element instance ${n}`,
        TestResource.elementInstance(n),
        () => TestUtil.readReferenceJson(TestResource.elementInstance(n)),
        writeElementInstance,
      ] as const,
  ),
  ...ceeSuiteTemplateResources().map((r) => [`CEE suite ${r.getCaseId()}`, r, () => TestUtil.readReferenceJson(r), writeTemplate] as const),
  ...ceeSuiteInstanceResources().map((r) => [`CEE suite ${r.getCaseId()}`, r, () => ceeSuiteInstanceAsStored(r), writeInstance] as const),
].map(([name, resource, source, write]) => [name, resource, source, write]);

const fixture = (file: string): string | null => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);

describe('the writers reproduce the generated fixtures the parity gate holds to Java', () => {
  // The gate generates and compares this repository's copy of the test artifacts, whatever CEDAR_HOME names.
  const cedarHome = process.env.CEDAR_HOME;
  beforeAll(() => {
    process.env.CEDAR_HOME = path.join(__dirname, '..', '..');
  });
  afterAll(() => {
    if (cedarHome === undefined) delete process.env.CEDAR_HOME;
    else process.env.CEDAR_HOME = cedarHome;
  });

  test.each(cases)('%s', (_name, resource, source, write) => {
    const expectedJson = fixture(TestUtil.getOwnGeneratedJsonFileName(resource));
    // A source the strict reader refuses has no fixture.
    if (expectedJson === null) {
      expect(() => write(source())).toThrow();
      return;
    }
    const written = write(source());
    expect(JSON.stringify(JSON.parse(written.json))).toBe(JSON.stringify(JSON.parse(expectedJson)));
    const expectedYaml = fixture(TestUtil.getOwnGeneratedYamlFileName(resource, false));
    if (expectedYaml !== null) expect(written.yaml.trim()).toBe(expectedYaml.trim());
    const expectedCompact = fixture(TestUtil.getOwnGeneratedYamlFileName(resource, true));
    if (expectedCompact !== null) expect(written.compact.trim()).toBe(expectedCompact.trim());
  });
});
