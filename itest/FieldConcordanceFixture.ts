import * as fs from 'node:fs';
import * as path from 'node:path';
import { JsonNode } from '../src';

export type Case = {
  id: string;
  type: string;
  feature: string;
  json: JsonNode;
  templateJson: JsonNode;
  yaml: string;
  compactYaml: string;
  templateYaml: string;
  templateCompactYaml: string;
  jsonFromYaml: JsonNode;
  jsonFromCompactYaml: JsonNode;
  templateJsonFromYaml: JsonNode;
  templateJsonFromCompactYaml: JsonNode;
  elementJson: JsonNode;
  elementYaml: string;
  elementCompactYaml: string;
  elementJsonFromYaml: JsonNode;
  elementJsonFromCompactYaml: JsonNode;
};
/**
 * The fixture records each field type's baseline whole, and every other case as what it changes: in
 * its JSON, the keys it sets and removes; in its YAML, the lines it replaces; and a document read back
 * from YAML against the case's own JSON. Java asserts that each case rebuilds exactly what it wrote,
 * so rebuilding it here gives Java's output.
 */
type Change = { at: string[]; set?: JsonNode; remove?: true };
type LineChanges = { keep: [number, number]; lines: string[] };
type Row = Omit<Case, JsonDocument | YamlDocument | ReadBack> &
  Record<JsonDocument | ReadBack, Change[]> &
  Record<YamlDocument, LineChanges>;
type JsonDocument = 'json' | 'templateJson' | 'elementJson';
type YamlDocument = 'yaml' | 'compactYaml' | 'templateYaml' | 'templateCompactYaml' | 'elementYaml' | 'elementCompactYaml';
type ReadBack =
  | 'jsonFromYaml'
  | 'jsonFromCompactYaml'
  | 'templateJsonFromYaml'
  | 'templateJsonFromCompactYaml'
  | 'elementJsonFromYaml'
  | 'elementJsonFromCompactYaml';
type Base = Pick<Case, JsonDocument | YamlDocument>;
const READ_BACK: Record<ReadBack, JsonDocument> = {
  jsonFromYaml: 'json',
  jsonFromCompactYaml: 'json',
  templateJsonFromYaml: 'templateJson',
  templateJsonFromCompactYaml: 'templateJson',
  elementJsonFromYaml: 'elementJson',
  elementJsonFromCompactYaml: 'elementJson',
};

function applyChanges(from: JsonNode, changes: Change[]): JsonNode {
  let result = structuredClone(from);
  for (const change of changes) {
    if (change.at.length === 0) {
      result = structuredClone(change.set as JsonNode);
      continue;
    }
    let parent = result as Record<string, JsonNode>;
    for (const key of change.at.slice(0, -1)) parent = parent[key] as Record<string, JsonNode>;
    const key = change.at[change.at.length - 1];
    if (change.remove) delete parent[key];
    else parent[key] = structuredClone(change.set as JsonNode);
  }
  return result;
}

function applyLineChanges(from: string, changes: LineChanges): string {
  const lines = from.split('\n');
  const [prefix, suffix] = changes.keep;
  return [...lines.slice(0, prefix), ...changes.lines, ...lines.slice(lines.length - suffix)].join('\n');
}

function expand(row: Row, base: Base): Case {
  const c = { id: row.id, type: row.type, feature: row.feature } as Case;
  for (const document of ['json', 'templateJson', 'elementJson'] as JsonDocument[]) {
    c[document] = applyChanges(base[document], row[document]);
  }
  const yamlDocuments: YamlDocument[] = ['yaml', 'compactYaml', 'templateYaml', 'templateCompactYaml', 'elementYaml', 'elementCompactYaml'];
  for (const document of yamlDocuments) {
    c[document] = applyLineChanges(base[document], row[document]);
  }
  for (const [document, against] of Object.entries(READ_BACK) as [ReadBack, JsonDocument][]) {
    c[document] = applyChanges(c[against], row[document]);
  }
  return c;
}

const directory = path.join(__dirname, 'resources/concordance');

/** The fixture's bytes, which its lock hashes. */
export const fieldMatrixBytes = fs.readFileSync(path.join(directory, 'java-field-matrix.json'));

/** The provenance the Java library recorded when the fixture was synced. */
export const fieldMatrixLock = JSON.parse(fs.readFileSync(path.join(directory, 'java-field-matrix-lock.json'), 'utf8'));

/**
 * A document no writer produces, stated in JSON, in full YAML, or in both: the field on its own, or
 * the field in a template or an element, with one value stated in a form Java refuses or reads in one
 * way. Each is recorded against a case, as a case is against its baseline, in the documents of its
 * scope. Where Java reads it, a reader must produce that case's documents; where Java refuses it, so
 * must every reader, and the case is the one it was made from.
 */
export type InputScope = 'field' | 'template' | 'element';
export type Input = {
  id: string;
  type: string;
  feature: string;
  against: string;
  refused: boolean;
  /** Words every refusal's message must contain, where Java records any. */
  mentioning?: string;
  scope: InputScope;
  json?: JsonNode;
  yaml?: string;
};
type InputRow = Omit<Input, 'scope' | 'json' | 'yaml'> & Partial<Record<JsonDocument, Change[]> & Record<YamlDocument, LineChanges>>;
/** The JSON and full YAML documents of each scope, as a case names them. */
export const INPUT_DOCUMENTS: Record<InputScope, { json: JsonDocument; yaml: YamlDocument; jsonFromYaml: ReadBack }> = {
  field: { json: 'json', yaml: 'yaml', jsonFromYaml: 'jsonFromYaml' },
  template: { json: 'templateJson', yaml: 'templateYaml', jsonFromYaml: 'templateJsonFromYaml' },
  element: { json: 'elementJson', yaml: 'elementYaml', jsonFromYaml: 'elementJsonFromYaml' },
};

/**
 * A field bound to a value constraint, alone and as a child, in the documents Java wrote. Java writes no
 * JSON for a bound field read from YAML until its constraint is supplied, so nothing is read back here.
 */
export type BoundField = Base & { id: string };

const fixture = JSON.parse(fieldMatrixBytes.toString()) as {
  bases: Record<string, Base>;
  cases: Row[];
  bound: BoundField[];
  inputs: InputRow[];
};

/** Every bound field of the Java field matrix. */
export const boundFields: BoundField[] = fixture.bound;

/** Every case of the Java field matrix, rebuilt into the documents Java wrote. */
export const fieldCases: Case[] = fixture.cases.map((row) => expand(row, fixture.bases[row.type]));

/** The case with the given identifier. */
export function fieldCase(id: string): Case {
  const found = fieldCases.find((c) => c.id === id);
  if (found === undefined) throw new Error(`The Java field matrix has no case ${id}`);
  return found;
}

/** Every input of the Java field matrix, rebuilt from the case it is recorded against. */
export const fieldInputs: Input[] = fixture.inputs.map((row) => {
  const against = fieldCase(row.against);
  const scopes = (Object.keys(INPUT_DOCUMENTS) as InputScope[]).filter((scope) => {
    const documents = INPUT_DOCUMENTS[scope];
    return row[documents.json] !== undefined || row[documents.yaml] !== undefined;
  });
  if (scopes.length !== 1) throw new Error(`The Java field matrix input ${row.id} states documents of ${scopes.length} scopes`);
  const scope = scopes[0];
  const documents = INPUT_DOCUMENTS[scope];
  const json = row[documents.json];
  const yaml = row[documents.yaml];
  return {
    id: row.id,
    type: row.type,
    feature: row.feature,
    against: row.against,
    refused: row.refused,
    ...(row.mentioning === undefined ? {} : { mentioning: row.mentioning }),
    scope,
    ...(json === undefined ? {} : { json: applyChanges(against[documents.json], json) }),
    ...(yaml === undefined ? {} : { yaml: applyLineChanges(against[documents.yaml], yaml) }),
  };
});
