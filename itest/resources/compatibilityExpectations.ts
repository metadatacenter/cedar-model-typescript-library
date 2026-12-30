import { TermProvenancePolicy } from '../../src';

export interface DiagnosticExpectation {
  errors: number;
  warnings: number;
  reason: string;
}

export interface RoundTripExpectation extends DiagnosticExpectation {
  roundTripErrors: number;
  roundTripWarnings: number;
}

export const CLEAN_DIAGNOSTICS = { errors: 0, warnings: 0 } as const;

export const diagnosticsFor = (
  expectations: Readonly<Record<string, DiagnosticExpectation>>,
  key: string | number,
): { errors: number; warnings: number } => {
  const expectation = expectations[String(key)];
  return expectation === undefined ? CLEAN_DIAGNOSTICS : { errors: expectation.errors, warnings: expectation.warnings };
};

export const CEE_TEMPLATE_DIAGNOSTICS: Readonly<Record<string, DiagnosticExpectation>> = {
  '008': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '009': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '011': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '012': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '016': { errors: 0, warnings: 2, reason: 'known production blueprint variations' },
  '041': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '043': { errors: 0, warnings: 69, reason: 'legacy context and UI metadata variations' },
  '045': { errors: 0, warnings: 13, reason: 'legacy context and UI metadata variations' },
  '063': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '071': { errors: 0, warnings: 6, reason: 'legacy context and UI metadata variations' },
  '072': { errors: 0, warnings: 5, reason: 'legacy context and UI metadata variations' },
  '073': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '075': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  '076': { errors: 0, warnings: 7, reason: 'legacy context and UI metadata variations' },
  '085': { errors: 0, warnings: 4, reason: 'legacy context and UI metadata variations' },
  '087': { errors: 0, warnings: 7, reason: 'legacy context and UI metadata variations' },
};

const CEE_INSTANCE_SIX_WARNING_CASES = [
  '004',
  '008',
  '009',
  '011',
  '012',
  '013',
  '015',
  '017',
  '018',
  '019',
  '020',
  '021',
  '024',
  '025',
  '026',
  '030',
  '032',
  '034',
  '035',
  '036',
  '041',
  '042',
  '044',
  '046',
  '057',
  '060',
  '063',
  '066',
];

export const CEE_INSTANCE_DIAGNOSTICS: Readonly<Record<string, DiagnosticExpectation>> = {
  ...Object.fromEntries(
    CEE_INSTANCE_SIX_WARNING_CASES.map((id) => [id, { errors: 0, warnings: 6, reason: 'legacy instance envelope variations' }]),
  ),
  '029': { errors: 0, warnings: 5, reason: 'legacy instance envelope variations' },
  '071': { errors: 0, warnings: 5, reason: 'legacy instance envelope variations' },
  '085': { errors: 0, warnings: 5, reason: 'legacy instance envelope variations' },
  '086': { errors: 0, warnings: 5, reason: 'legacy instance envelope variations' },
};

export const EXTERNAL_TEMPLATE_DIAGNOSTICS: Readonly<Record<string, DiagnosticExpectation>> = {
  'ADVANCETemplate.json': { errors: 0, warnings: 3, reason: 'known production blueprint variations' },
  'NullPropertyLabelsTemplate.json': { errors: 1, warnings: 12, reason: 'null property-label metadata' },
  'RADx2.0CLIGeneratedTemplate.json': {
    errors: 0,
    warnings: 3,
    reason: 'element @context closed to further IRIs, and @language in a field @context',
  },
  'RADxCLIGeneratedTemplate.json': { errors: 0, warnings: 2, reason: 'element @context closed to further IRIs' },
  'SimpleTemplateWithType.json': { errors: 0, warnings: 1, reason: 'known production blueprint variation' },
  'TemplateWithOverrideLabels.json': { errors: 0, warnings: 7, reason: 'legacy label metadata variations' },
  'template-029.json': { errors: 0, warnings: 6, reason: 'legacy deeply nested schema shape' },
  'template-037.json': { errors: 0, warnings: 5, reason: 'legacy static-field metadata variations' },
};

export const JSON_TEMPLATE_ROUND_TRIP_DIVERGENCES: Readonly<Record<string, RoundTripExpectation>> = {
  '3': {
    errors: 6,
    warnings: 1,
    roundTripErrors: 19,
    roundTripWarnings: 0,
    reason: 'legacy required/context/UI metadata and missing child property IRI differ from the canonical writer',
  },
  '4': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 2,
    roundTripWarnings: 0,
    reason: 'writer supplies missing _content on two static page breaks',
  },
  '9': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 2,
    roundTripWarnings: 0,
    reason: 'writer supplies missing _content on two static breaks',
  },
  '29': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 994,
    roundTripWarnings: 0,
    reason: 'large legacy template is intentionally canonicalized throughout',
  },
  '35': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 87,
    roundTripWarnings: 0,
    reason: 'legacy UI descriptions and pages are canonicalized',
  },
  '37': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 1,
    roundTripWarnings: 0,
    reason: 'writer supplies missing _content on a static field',
  },
  '40': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 5,
    roundTripWarnings: 0,
    reason: 'the stored value schemas require keys an instance may state as null, which the writer derives from the field kind',
  },
};

export const JSON_FIELD_ROUND_TRIP_DIVERGENCES: Readonly<Record<string, RoundTripExpectation>> = {
  '8': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 1,
    roundTripWarnings: 0,
    reason: 'legacy defaultValue presence is canonicalized',
  },
  '13': {
    errors: 0,
    warnings: 0,
    roundTripErrors: 5,
    roundTripWarnings: 0,
    reason: 'legacy @type schema and language metadata are canonicalized',
  },
};

export const JSON_ELEMENT_ROUND_TRIP_DIVERGENCES: Readonly<Record<string, RoundTripExpectation>> = {};

export const YAML_TEMPLATE_PARSE_DIVERGENCES: Readonly<Record<string, DiagnosticExpectation>> = {
  '3': {
    errors: 6,
    warnings: 1,
    reason: 'legacy JSON blueprint differs (including missing child property IRI), while its committed YAML remains historical',
  },
};

export const YAML_ELEMENT_PARSE_DIVERGENCES: Readonly<Record<string, DiagnosticExpectation>> = {};

/**
 * The vocabulary provenance declarations the canonical writer adds to a historical source: one for each
 * key the `properties` of an IRI-valued field it writes as one lacks. Each is one round-trip difference. The walk follows
 * `items` and `properties` and stops at a field, as `TermProvenancePolicy.declared` does.
 */
export const addedSchemaDeclarations = (node: unknown): number => {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return 0;
  const object = node as Record<string, unknown>;
  const inputType = (object._ui as Record<string, unknown> | undefined)?.inputType;
  // A historical list field may declare `@id`, and the writer canonicalizes it to the literal field it is.
  const rendersIri = inputType === 'textfield' || inputType === 'link' || (typeof inputType === 'string' && inputType.startsWith('ext-'));
  if (TermProvenancePolicy.isIriValuedField(object) && rendersIri) {
    const properties = object.properties as Record<string, unknown>;
    return TermProvenancePolicy.KEYS.filter((key) => !Object.hasOwn(properties, key)).length;
  }
  if (object['@type'] === 'https://schema.metadatacenter.org/core/TemplateField') return 0;
  const properties = object.properties;
  const children = properties !== null && typeof properties === 'object' ? Object.values(properties) : [];
  let added = 0;
  if (
    ['https://schema.metadatacenter.org/core/Template', 'https://schema.metadatacenter.org/core/TemplateElement'].includes(
      String(object['@type']),
    )
  ) {
    const props = properties as Record<string, Record<string, unknown>>;
    const terms = props['@context'].properties as Record<string, Record<string, unknown>>;
    added += Number(!props._annotations) + Number(!terms._annotations);
    if (object['@type'] === 'https://schema.metadatacenter.org/core/Template') {
      for (const key of [
        'rdfs:label',
        'schema:name',
        'schema:description',
        'schema:isBasedOn',
        'skos:notation',
        'pav:createdOn',
        'pav:createdBy',
        'pav:lastUpdatedOn',
        'oslc:modifiedBy',
        'pav:derivedFrom',
      ]) {
        if (terms[key])
          added += Number(!Object.hasOwn(terms[key], 'required')) + Number(!Object.hasOwn(terms[key], 'additionalProperties'));
      }
    }
  }
  return added + addedSchemaDeclarations(object.items) + children.reduce((sum: number, child) => sum + addedSchemaDeclarations(child), 0);
};
