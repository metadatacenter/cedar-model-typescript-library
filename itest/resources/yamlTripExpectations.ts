import { TripFamily } from './JsonThroughYaml';

/**
 * The known families each corpus case shows when its JSON is written through YAML (see `TripFamily`).
 * A case not listed shows none. `schemaText` is listed nowhere, since every schema artifact may show
 * it. A case that stops showing a family it declares fails as surely as one that starts showing a new one.
 */
const each = (family: TripFamily, ids: string[]): Record<string, readonly TripFamily[]> =>
  Object.fromEntries(ids.map((id) => [id, [family]]));

export const TRIP_FAMILIES: Readonly<Record<string, readonly TripFamily[]>> = {
  // These constraints rely on the implicit BioPortal system in their JSON sources.
  ...each('vocabularySystem', [
    'cee-template-015',
    'cee-template-021',
    'cee-template-041',
    'cee-template-042',
    'cee-template-056',
    'cee-template-057',
    'cee-template-063',
    'element-006',
    'field-021',
    'template-023',
    'template-024',
    'template-028',
    'template-030',
    'template-036',
    'template-040',
  ]),
  'cee-template-020': ['temporalRules', 'vocabularySystem'],
  'cee-template-043': ['temporalRules', 'vocabularySystem'],
  'cee-template-045': ['temporalRules', 'vocabularySystem'],
  'cee-template-046': ['temporalRules', 'vocabularySystem'],
  'cee-template-048': ['temporalRules', 'vocabularySystem'],
  'cee-template-066': ['temporalRules', 'vocabularySystem'],
  'cee-template-070': ['temporalRules', 'vocabularySystem'],
  'cee-template-071': ['temporalRules', 'vocabularySystem'],
  'cee-template-073': ['temporalRules', 'vocabularySystem'],
  'cee-template-075': ['temporalRules', 'vocabularySystem'],
  'cee-template-076': ['uiEntryFilled', 'vocabularySystem'],
  'cee-template-087': ['uiEntryFilled', 'vocabularySystem'],
  'template-029': ['temporalRules', 'vocabularySystem'],
  'template-038': ['temporalRules', 'vocabularySystem'],
  // Instances holding empty values, omitting children their template declares, holding fewer
  // occurrences of a repeated child than its lower bound, or stating property IRIs other than their
  // template's. cee-instance-072 also holds an element with nothing but an identifier.
  ...each('instanceCompletion', [
    'instance-002',
    'instance-004',
    'instance-005',
    'instance-009',
    'instance-011',
    'instance-012',
    'instance-013',
    'instance-015',
    'instance-016',
    'instance-017',
    'instance-018',
    'instance-019',
    'instance-020',
    'instance-021',
    'instance-022',
    'instance-023',
    'cee-instance-002',
    'cee-instance-016',
    'cee-instance-029',
    'cee-instance-046',
    'cee-instance-057',
    'cee-instance-063',
    'cee-instance-071',
    'cee-instance-072',
    'cee-instance-085',
    'cee-instance-086',
  ]),
  // Legacy temporal fields whose `_ui.temporalGranularity` / `_ui.timezoneEnabled` move into
  // `_valueConstraints` when carried through YAML.
  ...each('temporalRules', [
    'field-003',
    'template-010',
    'template-035',
    'cee-template-017',
    'cee-template-018',
    'cee-template-044',
  ]),
};

/** Cases the comparison cannot run on, and why. */
export const TRIP_EXCLUSIONS: Readonly<Record<string, string>> = {
  'template-003': 'child TextfieldChild has no property IRI mapping, which the strict YAML reader refuses, as Java does',
  'cee-template-004': 'an integer field states decimal places, which the strict readers refuse, as Java does',
  'cee-instance-004': 'its template is cee-template-004, which the strict readers refuse',
  'cee-template-086': 'deliberately malformed JSON, which the CEE reference test holds the reader to refusing',
  'instance-008': 'its template, https://repo.metadatacenter.org/templates/e26d7ff6-3a92-4445-85e4-fb2648c62500, is in no corpus case',
};
