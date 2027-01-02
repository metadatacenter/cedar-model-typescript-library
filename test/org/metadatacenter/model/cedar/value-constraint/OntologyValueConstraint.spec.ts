import { parse } from 'yaml';
import { CedarReaders, CedarWriters, ValueConstraintResolver, ValueConstraintVerificationError } from '../../../../../../src/index';
import { SchemaArtifactValidator } from '../../../../../../src/schema';

const sourceIri = 'http://purl.obolibrary.org/obo/cl.owl';
const id = 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000003';
const boundYaml = `type: controlled-term-field
name: Cell type
description: The cell type observed.
constraint:
  id: ${id}
  version: 1.0.0
id: https://repo.metadatacenter.org/template-fields/30000000-0000-4000-8000-000000000003
status: draft
version: 0.0.1
modelVersion: 1.7.0
`;

/**
 * An ontology operand's service address is retired. An operand that states one keeps it, verbatim,
 * through JSON, YAML and binding, in the position the field writer gives it, after `sourceIri`, because
 * the server refuses a value constraint whose JSON does not survive a trip through YAML exactly. Nothing
 * derives an address the operand does not state.
 */
const withoutAddress = ['type', 'sourceSystem', 'sourceAcronym', 'sourceName', 'sourceIri', 'version'];
const withAddress = ['type', 'sourceSystem', 'sourceAcronym', 'sourceName', 'sourceIri', 'sourceUri', 'version'];
test.each<[string, string | null, string[]]>([
  ['the https data.bioontology.org address', 'https://data.bioontology.org/ontologies/CL', withAddress],
  ['the http data.bioontology.org address', 'http://data.bioontology.org/ontologies/CL', withAddress],
  ['the https bioportal.bioontology.org address', 'https://bioportal.bioontology.org/ontologies/CL', withAddress],
  ['a BioPortal address for another acronym', 'https://data.bioontology.org/ontologies/CL-OLD', withAddress],
  ['an address outside BioPortal', 'http://purl.obolibrary.org/obo/cl/cl-basic.owl', withAddress],
  ['no address', null, withoutAddress],
])('standalone ontology with %s keeps it through JSON, YAML and binding', (_label, sourceUri, keys) => {
  const yamlReaders = CedarReaders.yaml().getStrict();
  const jsonReaders = CedarReaders.json().getStrict();
  const writers = CedarWriters.json().getStrict();
  const definition = yamlReaders.getValueConstraintReader().readFromString(`type: value-constraint
name: Cell types
description: Terms from the Cell Ontology.
id: ${id}
status: published
version: 1.0.0
modelVersion: 1.7.0
datatype: iri
values:
  - type: ontology
    vocabulary:
      acronym: CL
      name: Cell Ontology
      system: bioportal
      iri: ${sourceIri}
${sourceUri === null ? '' : `      serviceUri: ${sourceUri}\n`}      version:
        id: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
`).valueConstraint;
  expect(definition.rules.ontologies[0].uri?.getValue() ?? null).toBe(sourceUri);

  const source = writers.getValueConstraintWriter().getAsJsonNode(definition);
  const [operand] = (source._valueConstraints as { values: Record<string, unknown>[] }).values;
  expect(Object.keys(operand)).toEqual(keys);
  expect(operand.sourceIri).toBe(sourceIri);
  if (sourceUri === null) expect(Object.hasOwn(operand, 'sourceUri')).toBe(false);
  else expect(operand.sourceUri).toBe(sourceUri);
  expect(SchemaArtifactValidator.validate(source, 'value-constraint').canSave).toBe(true);
  const revision = jsonReaders.getValueConstraintReader().readFromObject(source).valueConstraint;
  expect(revision.equals(definition)).toBe(true);
  for (const compact of [false, true]) {
    const document = CedarWriters.yaml().getStrict().getValueConstraintWriter().getAsYamlString(revision, compact);
    const item = (parse(document) as { values: Record<string, unknown>[] }).values[0];
    expect(Object.keys(item)).toEqual(['type', 'vocabulary']);
    expect(Object.keys(item.vocabulary as object)).toEqual([
      'acronym',
      'system',
      'name',
      'iri',
      ...(sourceUri ? ['serviceUri'] : []),
      'version',
    ]);
    const reader = compact ? CedarReaders.yaml().getStrictForCompact() : yamlReaders;
    const fromYaml = reader.getValueConstraintReader().readFromString(document).valueConstraint;
    expect(fromYaml.rules.ontologies[0].uri?.getValue() ?? null).toBe(sourceUri);
    expect(fromYaml.rules.equals(definition.rules)).toBe(true);
    expect(writers.getValueConstraintWriter().getAsJsonNode(fromYaml)._valueConstraints).toEqual(source._valueConstraints);
  }

  const registry = ValueConstraintResolver.registryFrom([revision]);
  const field = yamlReaders.getTemplateFieldReader().readFromString(boundYaml).field;
  const bound = ValueConstraintResolver.resolveField(field, registry);
  const snapshot = writers.getFieldWriterForField(bound).getAsJsonNode(bound);
  const [ontology] = (snapshot._valueConstraints as { ontologies: Record<string, unknown>[] }).ontologies;
  expect(ontology.iri).toBe(sourceIri);
  if (sourceUri === null) expect(Object.hasOwn(ontology, 'uri')).toBe(false);
  else expect(ontology.uri).toBe(sourceUri);
  expect(SchemaArtifactValidator.validate(snapshot, 'field').canSave).toBe(true);
  ValueConstraintResolver.verifyFieldProjection(bound, registry);
  ontology.uri = 'https://example.org/ontologies/other';
  const altered = jsonReaders.getTemplateFieldReader().readFromObject(snapshot).field;
  expect(() => ValueConstraintResolver.verifyFieldProjection(altered, registry)).toThrow(ValueConstraintVerificationError);
});
