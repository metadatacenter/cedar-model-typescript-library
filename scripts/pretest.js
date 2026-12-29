const fs = require('fs').promises;
const path = require('path');
const prettier = require('prettier');
const fieldsTestFolderPath = 'cedar-test-artifacts/artifacts/fields';
const elementsTestFolderPath = 'cedar-test-artifacts/artifacts/elements';
const templatesTestFolderPath = 'cedar-test-artifacts/artifacts/templates';
const instancesTestFolderPath = 'cedar-test-artifacts/artifacts/instances';
const elementInstancesTestFolderPath = 'cedar-test-artifacts/artifacts/element-instances';
const ceeSuiteTestFolderPath = 'cedar-test-artifacts/artifacts/cee-suite';

/**
 * The numbered fields and templates both libraries refuse to read, by the words of the refusal. Their
 * fixtures are historical, are kept as they were written, and are never regenerated. The Java library
 * lists the same ones in its corpus-expected-rejections.json.
 *
 *  - field 001 states the default 'default value' and the pattern 'regex'.
 *  - template 008 states the default 'Default Value', whose second capital its field's pattern forbids.
 *  - template 020 states the default 'Option 11', which is none of the four options its field offers.
 */
const refusedFields = { 1: 'The default value does not match the field pattern' };
const refusedTemplates = { 8: 'The default value does not match the field pattern', 20: 'Not one of the permitted choices.' };

async function generateTestCases() {
  let fieldTestNumbers = [];
  let elementTestNumbers = [];
  let templateTestNumbers = [];
  let instanceTestNumbers = [];
  let elementInstanceTestNumbers = [];
  let ceeSuiteTestMap = {};

  const subfoldersInFields = await fs.readdir(fieldsTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInFields) {
    if (dirent.isDirectory()) {
      const number = parseInt(dirent.name, 10);
      if (!(number in refusedFields)) fieldTestNumbers.push(number);
    }
  }

  const subfoldersInElements = await fs.readdir(elementsTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInElements) {
    if (dirent.isDirectory()) {
      elementTestNumbers.push(parseInt(dirent.name, 10));
    }
  }

  const subfoldersInTemplates = await fs.readdir(templatesTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInTemplates) {
    if (dirent.isDirectory()) {
      const number = parseInt(dirent.name, 10);
      if (!(number in refusedTemplates)) templateTestNumbers.push(number);
    }
  }

  const subfoldersInInstances = await fs.readdir(instancesTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInInstances) {
    if (dirent.isDirectory()) {
      instanceTestNumbers.push(parseInt(dirent.name, 10));
    }
  }

  const subfoldersInElementInstances = await fs.readdir(elementInstancesTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInElementInstances) {
    if (dirent.isDirectory()) {
      elementInstanceTestNumbers.push(parseInt(dirent.name, 10));
    }
  }

  const subfoldersInCEESuite = await fs.readdir(ceeSuiteTestFolderPath, { withFileTypes: true });
  for (const dirent of subfoldersInCEESuite) {
    if (dirent.isDirectory()) {
      const dirName = dirent.name;
      const map = {
        template: false,
        instance: false,
      };

      const subfolderPath = path.join(ceeSuiteTestFolderPath, dirName);
      const filesInSubfolder = await fs.readdir(subfolderPath);

      const expectedTemplateFile = `template-${dirName}.json`;
      const expectedInstanceFile = `instance-${dirName}.json`;

      map.template = filesInSubfolder.includes(expectedTemplateFile);
      map.instance = filesInSubfolder.includes(expectedInstanceFile);

      ceeSuiteTestMap[parseInt(dirName, 10)] = map;
    }
  }
  function numberArrayToString(arr) {
    return '[\n  ' + arr.map((item) => `${item}`).join(',\n  ') + ',\n]';
  }

  let ceeJsonString = JSON.stringify(ceeSuiteTestMap, null, 2);
  ceeJsonString = ceeJsonString.replace(/\"/g, "'");
  ceeJsonString = ceeJsonString.replace(/\'template\'/g, 'template');
  ceeJsonString = ceeJsonString.replace(/\'instance\'/g, 'instance');
  ceeJsonString = ceeJsonString.replace(/true\n/g, 'true,\n');
  ceeJsonString = ceeJsonString.replace(/false\n/g, 'false,\n');
  ceeJsonString = ceeJsonString.replace(/\}\n/g, '},\n');

  // Use the arrayToString function for each test case type
  const content =
    `export const fieldTestNumbers: number[] = ${numberArrayToString(fieldTestNumbers)};\n` +
    `export const elementTestNumbers: number[] = ${numberArrayToString(elementTestNumbers)};\n` +
    `export const templateTestNumbers: number[] = ${numberArrayToString(templateTestNumbers)};\n` +
    `export const refusedFields: Readonly<Record<number, string>> = ${JSON.stringify(refusedFields)};\n` +
    `export const refusedTemplates: Readonly<Record<number, string>> = ${JSON.stringify(refusedTemplates)};\n` +
    `export const instanceTestNumbers: number[] = ${numberArrayToString(instanceTestNumbers)};\n` +
    `export const elementInstanceTestNumbers: number[] = ${numberArrayToString(elementInstanceTestNumbers)};\n` +
    `export const ceeSuiteTestMap = ${ceeJsonString};\n`;
  // The file is checked in, so it has to come out of here formatted the way the repository formats
  // everything else. Written raw, it differed from its committed self on every run — same numbers,
  // different line breaks — and left the working tree dirty after each test run.
  const generatedFile = 'itest/resources/generatedTestCases.ts';
  const prettierOptions = await prettier.resolveConfig(generatedFile);
  const formatted = await prettier.format(content, { ...prettierOptions, filepath: generatedFile });
  await fs.writeFile(generatedFile, formatted, { encoding: 'utf8' });
}

generateTestCases();
