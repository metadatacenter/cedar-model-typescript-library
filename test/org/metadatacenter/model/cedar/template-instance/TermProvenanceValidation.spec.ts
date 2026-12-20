import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  InstanceDataControlledAtom,
  InstanceValidator,
  JsonNode,
  JsonTemplateInstanceReader,
  JsonTemplateReader,
  ModelDrafts,
  TermProvenancePolicy,
} from '../../../../../../src';

/**
 * Vocabulary provenance on IRI-valued field values, against templates published before provenance
 * existed and against templates that declare it. Mirrors cedar-model-validation-library's
 * `TermProvenanceValidationTest`, on the same resources, so the editor's Save follows the Java verdict.
 *
 * The editor opens a document with the February 2024 readers and judges it against the stored
 * template. A document a reader refuses cannot be saved, which is how the readers' refusals of
 * malformed provenance meet the Java validator's.
 */
type Node = Record<string, unknown>;

const FIELD = 'Study Name';
const resources = join(__dirname, '..', '..', '..', '..', '..', 'resources', 'term-provenance');
const resource = (name: string): Node => JSON.parse(readFileSync(join(resources, name), 'utf8')) as Node;

function template(fieldResource: string, multiple = false): Node {
  const result = resource('single-field-template.json');
  const field = resource(fieldResource);
  (result.properties as Node)[FIELD] = multiple ? { type: 'array', minItems: 0, items: field } : field;
  return result;
}

function declaringTemplate(): Node {
  const result = template('controlled-text-field.json');
  declare((result.properties as Node)[FIELD] as Node);
  return result;
}

function declare(field: Node): Node {
  Object.assign(field.properties as Node, TermProvenancePolicy.declarations());
  return field;
}

function instance(value: unknown): Node {
  const result = resource('single-field-instance.jsonld');
  result[FIELD] = value;
  return result;
}

function term(): Node {
  return {
    '@id': 'http://purl.obolibrary.org/obo/DOID_9351',
    'rdfs:label': 'diabetes mellitus',
    sourceSystem: 'bioportal',
    sourceIri: 'http://purl.obolibrary.org/obo/doid',
    version: { id: '63ef56df1a', effectiveDate: '2026-07-01', declaredVersion: '2026-06-30' },
  };
}

/** The editor's judgement, or null where a reader refuses the instance or the template. */
function report(document: Node, stored: Node, options: { asWritten?: boolean; verbatim?: boolean } = {}) {
  let parsed;
  try {
    parsed = JsonTemplateInstanceReader.getFebruary2024().readFromObject(document as JsonNode).instance;
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) throw error;
    return null;
  }
  const model = JsonTemplateReader.getFebruary2024().readFromObject(stored as JsonNode).template;
  return InstanceValidator.validateReport(parsed, model, stored as JsonNode, options);
}

const JUDGEMENTS = [{}, { asWritten: true }, { verbatim: true }];

function canSave(document: Node, stored: Node): boolean {
  const verdicts = JUDGEMENTS.map((options) => report(document, stored, options)?.canSave ?? false);
  // Each way the editor judges an instance reaches the same verdict on these cases.
  expect(new Set(verdicts).size).toBe(1);
  return verdicts[0];
}

describe('vocabulary provenance against a stored template', () => {
  test.each(['controlled-text-field.json', 'link-field.json', 'orcid-field.json'])(
    'an IRI field of a published template admits provenance (%s)',
    (fieldResource) => {
      const stored = template(fieldResource);
      const before = JSON.stringify(stored);
      expect(canSave(instance(term()), stored)).toBe(true);
      expect(JSON.stringify(stored)).toBe(before);
    },
  );

  test('an unversioned authority value omits the version', () => {
    const value = term();
    delete value.version;
    Object.assign(value, { '@id': 'https://orcid.org/0000-0002-1825-0097', sourceSystem: 'orcid', sourceIri: 'https://orcid.org/' });
    expect(canSave(instance(value), template('orcid-field.json'))).toBe(true);
  });

  test('each value of a multiple field carries its own provenance', () => {
    const other: Node = { ...term(), '@id': 'http://purl.obolibrary.org/obo/DOID_4', 'rdfs:label': 'disease' };
    delete other.version;
    const values: Node[] = [term(), other, { '@id': 'http://purl.obolibrary.org/obo/DOID_162', 'rdfs:label': 'cancer' }];
    const stored = template('controlled-text-field.json', true);
    expect(canSave(instance(values), stored)).toBe(true);

    // The reader refuses the empty system, so the editor cannot open the instance to save it.
    values[1].sourceSystem = '';
    expect(canSave(instance(values), stored)).toBe(false);
  });

  test('a value of a multiple field drafted with an empty system is refused at its own path', () => {
    const stored = template('controlled-text-field.json', true);
    const parsed = JsonTemplateInstanceReader.getFebruary2024().readFromObject(instance([term(), term()]) as JsonNode).instance;
    const model = JsonTemplateReader.getFebruary2024().readFromObject(stored as JsonNode).template;
    // A draft holds what an editor puts in it, so the validator judges the shape.
    const draft = ModelDrafts.copyOf(parsed);
    const values = draft.dataContainer.values[FIELD] as InstanceDataControlledAtom[];
    ModelDrafts.assign(values[1], { sourceSystem: '' });
    const result = InstanceValidator.validateReport(ModelDrafts.finish(draft), model, stored as JsonNode);
    expect(result.canSave).toBe(false);
    expect(result.findings.filter((finding) => finding.code === 'valueShape').map((finding) => finding.path)).toEqual([
      `/${FIELD}/1/sourceSystem`,
    ]);
  });

  test('a drafted blank version id is refused at its path', () => {
    const stored = template('controlled-text-field.json');
    const parsed = JsonTemplateInstanceReader.getFebruary2024().readFromObject(instance(term()) as JsonNode).instance;
    const model = JsonTemplateReader.getFebruary2024().readFromObject(stored as JsonNode).template;
    const draft = ModelDrafts.copyOf(parsed);
    ModelDrafts.assign(draft.dataContainer.values[FIELD] as InstanceDataControlledAtom, { version: { id: ' ' } });
    const result = InstanceValidator.validateReport(ModelDrafts.finish(draft), model, stored as JsonNode);
    expect(result.canSave).toBe(false);
    expect(result.findings.filter((finding) => finding.code === 'valueShape').map((finding) => finding.path)).toEqual([
      `/${FIELD}/version/id`,
    ]);
  });

  test('a value without provenance stays valid', () => {
    const value = { '@id': 'http://purl.obolibrary.org/obo/DOID_9351', 'rdfs:label': 'diabetes mellitus' };
    expect(canSave(instance(value), template('controlled-text-field.json'))).toBe(true);
  });

  test('other undeclared keys are still refused', () => {
    expect(canSave(instance({ ...term(), source: 'Human Disease Ontology (DOID)' }), template('controlled-text-field.json'))).toBe(false);
  });

  test('a literal field refuses provenance', () => {
    expect(canSave(instance({ '@value': 'diabetes', sourceSystem: 'bioportal' }), template('text-field.json'))).toBe(false);
    expect(canSave(instance({ '@value': 'diabetes', version: { id: '63ef56df1a' } }), template('text-field.json'))).toBe(false);
  });

  test('a literal field refuses a term that carries provenance', () => {
    const result = report(instance(term()), template('text-field.json'));
    expect(result?.canSave).toBe(false);
    expect(result?.findings.some((finding) => finding.path === `/${FIELD}/sourceSystem`)).toBe(true);
  });

  test.each([
    '{"sourceSystem": null}',
    '{"sourceSystem": 7}',
    '{"sourceIri": ""}',
    '{"sourceIri": "not an iri"}',
    '{"version": "latest"}',
    '{"version": {}}',
    '{"version": {"id": ""}}',
    '{"version": {"id": "   "}}',
    '{"version": {"id": "a", "effectiveDate": 20260701}}',
    '{"version": {"id": "a", "declaredVersion": null}}',
    '{"version": {"id": "a", "released": "2026-07-01"}}',
  ])('malformed provenance is refused: %s', (change) => {
    const value = { ...term(), ...(JSON.parse(change) as Node) };
    expect(canSave(instance(value), template('controlled-text-field.json'))).toBe(false);
    expect(canSave(instance(value), declaringTemplate())).toBe(false);
  });

  // The readers refuse each of these, so only a draft reaches the validator with one. It refuses each too.
  // A draft's unknown version key is not among them: the writers write the version triple alone.
  test.each([
    { sourceSystem: 7 },
    { sourceSystem: '' },
    { sourceIri: '' },
    { sourceIri: 'not an iri' },
    { version: 'latest' },
    { version: {} },
    { version: { id: '' } },
    { version: { id: '   ' } },
    { version: { id: 'a', effectiveDate: 20260701 } },
    { version: { id: 'a', declaredVersion: null } },
  ])('the validator refuses drafted malformed provenance: %j', (change) => {
    for (const stored of [template('controlled-text-field.json'), declaringTemplate()]) {
      const parsed = JsonTemplateInstanceReader.getFebruary2024().readFromObject(instance(term()) as JsonNode).instance;
      const model = JsonTemplateReader.getFebruary2024().readFromObject(stored as JsonNode).template;
      const draft = ModelDrafts.copyOf(parsed);
      ModelDrafts.assign(draft.dataContainer.values[FIELD] as InstanceDataControlledAtom, change as never);
      const finished = ModelDrafts.finish(draft);
      expect(InstanceValidator.validateReport(finished, model, stored as JsonNode).canSave).toBe(false);
      expect(InstanceValidator.validateReport(finished, model, stored as JsonNode, { asWritten: true }).canSave).toBe(false);
    }
  });

  test('without the stored template, the field as the model writes it admits provenance', () => {
    const stored = template('controlled-text-field.json');
    const parsed = JsonTemplateInstanceReader.getFebruary2024().readFromObject(instance(term()) as JsonNode).instance;
    const model = JsonTemplateReader.getFebruary2024().readFromObject(stored as JsonNode).template;
    expect(InstanceValidator.validateReport(parsed, model).canSave).toBe(true);
  });

  test('provenance needs a term', () => {
    expect(canSave(instance({ sourceSystem: 'bioportal' }), template('controlled-text-field.json'))).toBe(false);
    expect(canSave(instance({ sourceSystem: 'bioportal' }), declaringTemplate())).toBe(false);
  });

  test('a template declaring provenance judges the same', () => {
    expect(canSave(instance(term()), declaringTemplate())).toBe(true);
    expect(canSave(instance({ ...term(), source: 'x' }), declaringTemplate())).toBe(false);
  });

  test('a notation is admitted only where the template declares it', () => {
    const value = { ...term(), 'skos:notation': 'DOID:9351' };
    expect(canSave(instance(value), template('controlled-text-field.json'))).toBe(false);
    const stored = declaringTemplate();
    (((stored.properties as Node)[FIELD] as Node).properties as Node)['skos:notation'] = { type: ['string', 'null'] };
    expect(canSave(instance(value), stored)).toBe(true);
  });
});

describe('TermProvenancePolicy.declared', () => {
  test('leaves a complete template alone and copies one that lacks declarations', () => {
    const complete = declaringTemplate();
    expect(TermProvenancePolicy.declared(complete)).toBe(complete);
    const legacy = template('controlled-text-field.json', true);
    const before = JSON.stringify(legacy);
    const judged = TermProvenancePolicy.declared(legacy);
    expect(judged).not.toBe(legacy);
    expect(JSON.stringify(legacy)).toBe(before);
    const items = ((judged.properties as Node)[FIELD] as Node).items as Node;
    expect(Object.keys(items.properties as Node)).toEqual(['@type', 'rdfs:label', '@id', 'sourceSystem', 'sourceIri', 'version']);
    const literal = template('text-field.json');
    expect(TermProvenancePolicy.declared(literal)).toBe(literal);
  });
});
