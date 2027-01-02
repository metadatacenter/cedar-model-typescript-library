import type { ValueConstraintsControlledTermField } from '../field/dynamic/controlled-term/ValueConstraintsControlledTermField';
import { JsonNode } from '../types/basic-types/JsonNode';
import { JsonPath } from '../util/path/JsonPath';
import { JavaStrings } from '../util/JavaStrings';
import { yamlKind } from '../../../io/reader/yaml/YamlRefusals';
import { YamlKeys } from '../constants/YamlKeys';
import { VocabularySystem } from '../../../policy/VocabularySystem';
import { BioportalTermType } from '../types/bioportal-types/BioportalTermType';

const keys = YamlKeys.Controlled;
export const DEFAULT_LIST_SOURCE = 'CEDAR';

/** Only JSON can leave the vocabulary system implicit. */
export function yamlSystem(system: string | null): string {
  return system === null || JavaStrings.isBlank(system) ? 'bioportal' : system;
}

// JSON actions have no sourceSystem. Recover it from the matching field vocabulary.
export function actionSystem(acronym: string, constraints: ValueConstraintsControlledTermField): string {
  const systems = new Set<string>();
  for (const item of constraints.ontologies) if (item.acronym === acronym) systems.add(yamlSystem(item.sourceSystem));
  for (const item of constraints.classes) {
    if (item.type === BioportalTermType.ONTOLOGY_CLASS && item.source === acronym) systems.add(yamlSystem(item.sourceSystem));
  }
  for (const item of constraints.branches) if (item.acronym === acronym) systems.add(yamlSystem(item.sourceSystem));
  if (systems.size > 1) throw new Error('Ambiguous vocabulary system for action on ' + acronym);
  return systems.values().next().value ?? 'bioportal';
}

function requiredText(node: JsonNode, key: string, path: JsonPath): string {
  const at = path.add(key).toPointer();
  if (!Object.hasOwn(node, key)) throw new Error(`Missing required key at ${at}.`);
  const value: unknown = node[key];
  if (typeof value !== 'string') throw new Error(`Expected a string, not ${yamlKind(value)} at ${at}.`);
  if (JavaStrings.isBlank(value)) throw new Error(`Expected a string that is not blank at ${at}.`);
  return value;
}

/** A term or action can name a list source or bind a vocabulary. Only the latter requests resolution. */
export function readYamlBinding(entry: JsonNode, path: JsonPath, allowList: boolean) {
  const node = entry[keys.vocabulary];
  if (allowList && !Object.hasOwn(entry, keys.vocabulary)) {
    const source = Object.hasOwn(entry, keys.source) ? requiredText(entry, keys.source, path) : DEFAULT_LIST_SOURCE;
    return { source, type: BioportalTermType.VALUE, vocabulary: JsonNode.getEmpty() };
  }
  if (Object.hasOwn(entry, keys.source))
    throw new Error(
      `A ${keys.source} identifies a list, so it cannot stand beside a ${keys.vocabulary} at ${path.add(keys.source).toPointer()}.`,
    );
  const at = path.add(keys.vocabulary);
  if (!Object.hasOwn(entry, keys.vocabulary)) throw new Error(`Missing required key at ${at.toPointer()}.`);
  if (!node || typeof node !== 'object' || Array.isArray(node))
    throw new Error(`Expected a mapping, not ${yamlKind(node)} at ${at.toPointer()}.`);
  const vocabulary = node as JsonNode;
  const source = requiredText(vocabulary, keys.acronym, at);
  VocabularySystem.assertValid(requiredText(vocabulary, keys.system, at), at.add(keys.system).toPointer());
  if (!allowList) requiredText(vocabulary, YamlKeys.name, at);
  return { source, type: BioportalTermType.ONTOLOGY_CLASS, vocabulary };
}
