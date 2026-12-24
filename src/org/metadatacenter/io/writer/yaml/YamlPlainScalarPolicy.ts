import { YamlValues } from '../../../model/cedar/constants/YamlValues';
import { BRANCH_OPERATORS } from '../../../model/cedar/field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import { BioportalTermTypeYamlValues } from '../../../model/cedar/types/bioportal-types/BioportalTermType';
import { BiboStatusYamlValues } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { NumberTypeValues } from '../../../model/cedar/types/wrapped-types/NumberType';
import { SemVer } from '../../../model/cedar/types/wrapped-types/SemVer';
import { TemporalGranularityValues } from '../../../model/cedar/types/wrapped-types/TemporalGranularity';
import { TemporalTypeValues } from '../../../model/cedar/types/wrapped-types/TemporalType';
import { TimeFormatValues } from '../../../model/cedar/types/wrapped-types/TimeFormat';
import { YamlArtifactTypeValues } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';

// Spellings resolved as numbers, booleans, or null by a YAML 1.1 or 1.2 reader. The Java library's
// YamlScalarQuotingChecker applies the same cross-version boundary.
const someReaderWouldClaim = [
  // YAML 1.1 readers also resolve date-like mapping keys as timestamps.
  /^\d{4}-\d{1,2}-\d{1,2}(?:$|[Tt ])/,
  /^(y|Y|n|N|yes|Yes|YES|no|No|NO|on|On|ON|off|Off|OFF|true|True|TRUE|false|False|FALSE)$/,
  /^(null|Null|NULL|~|<<|=)$/,
  /^[-+]?[0-9][0-9_]*$/,
  /^[-+]?0[xX][0-9a-fA-F_]+$/,
  /^[-+]?0[bB][01_]+$/,
  /^[-+]?0[oO]?[0-7_]+$/,
  /^[-+]?[0-9_]*\.?[0-9_]+([eE][-+]?[0-9]+)?$/,
  /^[-+]?\.(inf|Inf|INF|nan|NaN|NAN)$/,
  /^[-+]?[0-9][0-9_]*(:[0-5]?[0-9])+(\.[0-9_]*)?$/,
];

function plainCannotCarry(text: string): boolean {
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    const control =
      codePoint === 0x09 || codePoint === 0x0d || (codePoint <= 0x1f && codePoint !== 0x0a) || (codePoint >= 0x7f && codePoint <= 0xa0);
    const exoticSpace =
      codePoint === 0x1680 ||
      (codePoint >= 0x2000 && codePoint <= 0x200a) ||
      codePoint === 0x2028 ||
      codePoint === 0x2029 ||
      codePoint === 0x202f ||
      codePoint === 0x205f ||
      codePoint === 0x3000 ||
      codePoint === 0xfeff;
    const nonPrintable = (codePoint >= 0xd800 && codePoint <= 0xdfff) || codePoint === 0xfffe || codePoint === 0xffff;
    if (control || exoticSpace || nonPrintable) {
      return true;
    }
  }
  return text.startsWith(' ') || text.endsWith(' ') || text.includes(' \n') || text.length === 0;
}

export function plainScalarNeedsQuoting(text: string): boolean {
  return someReaderWouldClaim.some((pattern) => pattern.test(text)) || plainCannotCarry(text);
}

const typeValues = new Set<string>([
  ...Object.values(YamlArtifactTypeValues),
  'element-instance',
  YamlValues.Controlled.class,
  BioportalTermTypeYamlValues.VALUE,
  YamlValues.Controlled.ontology,
  YamlValues.Controlled.branch,
  YamlValues.Controlled.valueSet,
  YamlValues.Controlled.reference,
  YamlValues.Controlled.intersection,
]);

const datatypeValues = new Set<string>([
  'xsd:duration',
  'xsd:boolean',
  'xsd:string',
  'xsd:anyURI',
  ...Object.values(TemporalTypeValues),
  ...Object.values(NumberTypeValues),
  YamlValues.iri,
]);

const granularities = new Set(Object.values(TemporalGranularityValues));

// These are the only string-valued YAML positions owned completely by CEDAR. Every other string is
// left double-quoted, even when its current spelling happens to be safe as a plain scalar.
const closedVocabularies: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['type', typeValues],
  ['status', new Set(Object.values(BiboStatusYamlValues))],
  ['datatype', datatypeValues],
  ['action', new Set(['move', 'delete'])],
  ['granularity', granularities],
  ['coarsestGranularity', granularities],
  ['finestGranularity', granularities],
  ['termType', new Set(Object.values(BioportalTermTypeYamlValues))],
  ['operator', new Set<string>(BRANCH_OPERATORS)],
  ['inputTimeFormat', new Set(Object.values(TimeFormatValues))],
]);

export const yamlPlainScalarFields: ReadonlySet<string> = new Set([...closedVocabularies.keys(), 'version', 'modelVersion']);

export function mayWriteYamlValuePlain(field: string, value: string): boolean {
  // A version is in its vocabulary when the Java library would read it, as Java's YamlPlainScalarPolicy decides.
  const inVocabulary =
    closedVocabularies.get(field)?.has(value) ?? ((field === 'version' || field === 'modelVersion') && SemVer.isValid(value));
  return inVocabulary && !plainScalarNeedsQuoting(value);
}

/** Same ASCII allowlist as Java's YamlScalarQuotingChecker; no emitter heuristics. */
export function yamlKeyNeedsQuoting(text: string): boolean {
  // The end assertion is strict: JavaScript's $ also matches before a final newline.
  return !/^[A-Za-z_](?:[A-Za-z0-9_ -]*[A-Za-z0-9_-])?$(?![\s\S])/.test(text) || /^(y|yes|n|no|true|false|on|off|null)$/i.test(text);
}
