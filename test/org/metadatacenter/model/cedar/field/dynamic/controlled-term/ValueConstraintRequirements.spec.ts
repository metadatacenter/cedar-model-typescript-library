import { BioportalTermType, Iri } from '../../../../../../../../src';
import { ValueConstraintRequirements } from '../../../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ValueConstraintRequirements';

/**
 * A controlled-term constraint refuses a missing value whether the caller leaves it empty, passes null or
 * passes nothing at all. A caller in plain JavaScript, or one handing on parsed JSON, can pass null or
 * undefined where the types say a string, an IRI or a term type, so each is read here from JSON.
 */
const parsed = JSON.parse('{"absent": null}');
const missing = [
  ['null', parsed.absent],
  ['undefined', parsed.notThere],
] as const;

describe('a controlled-term constraint requirement', () => {
  test.each(missing)('refuses a %s text', (_name, value) => {
    expect(() => ValueConstraintRequirements.requireText(value, 'a name', 'An ontology constraint')).toThrow(
      'An ontology constraint requires a name.',
    );
  });

  test('refuses an empty text and accepts a stated one', () => {
    expect(() => ValueConstraintRequirements.requireText('', 'a name', 'An ontology constraint')).toThrow('requires a name');
    expect(() => ValueConstraintRequirements.requireText('Disease', 'a name', 'An ontology constraint')).not.toThrow();
  });

  test.each(missing)('refuses a %s IRI', (_name, value) => {
    expect(() => ValueConstraintRequirements.requireIri(value, 'a URI', 'A branch constraint')).toThrow(
      'A branch constraint requires a URI.',
    );
  });

  test('refuses an empty IRI and accepts a stated one', () => {
    expect(() => ValueConstraintRequirements.requireIri(Iri.empty(), 'a URI', 'A branch constraint')).toThrow('requires a URI');
    expect(() =>
      ValueConstraintRequirements.requireIri(new Iri('http://purl.obolibrary.org/obo/DOID_4'), 'a URI', 'A branch constraint'),
    ).not.toThrow();
  });

  test.each(missing)('refuses a %s term type', (_name, value) => {
    expect(() => ValueConstraintRequirements.requireTermType(value, 'A class constraint')).toThrow(
      'A class constraint requires a term type.',
    );
  });

  test('refuses the empty term type and accepts a stated one', () => {
    expect(() => ValueConstraintRequirements.requireTermType(BioportalTermType.NULL, 'A class constraint')).toThrow('requires a term type');
    expect(() => ValueConstraintRequirements.requireTermType(BioportalTermType.ONTOLOGY_CLASS, 'A class constraint')).not.toThrow();
  });
});
