import { ModelCopies } from '../../../../../src';
import {
  CedarBuilders,
  CedarFieldType,
  CedarWriters,
  ChildDeploymentInfo,
  ChildDeploymentInfoStatic,
  ControlledTermActionBuilder,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermOntologyBuilder,
  ControlledTermValueSetBuilder,
  BioportalTermType,
  Iri,
  JsonNode,
  SchemaVersion,
  TemporalField,
  TemporalGranularity,
  TemporalType,
} from '../../../../../src';
import { AdditionalProperties } from '../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/AdditionalProperties';
import { JsonValueConstraintsActionWriter } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/action/JsonValueConstraintsActionWriter';
import { JsonValueConstraintsBranchWriter } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/JsonValueConstraintsBranchWriter';
import { JsonValueConstraintsClassWriter } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/class/JsonValueConstraintsClassWriter';
import { JsonValueConstraintsOntologyWriter } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ontology/JsonValueConstraintsOntologyWriter';
import { JsonValueConstraintsValueSetWriter } from '../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/value-set/JsonValueConstraintsValueSetWriter';

describe('writer edge cases', () => {
  test('atomic JSON writing handles null, fallback, open-property, and unsupported values', () => {
    const writer = CedarWriters.json().getStrict().getAtomicWriter();

    expect(writer.write(null)).toBeNull();
    expect(writer.write(SchemaVersion.NULL)).toBe(SchemaVersion.CURRENT.getValue());
    expect(writer.write(AdditionalProperties.ALLOW_ATTRIBUTE_VALUE)).toEqual(expect.objectContaining({ type: expect.anything() }));
    expect(writer.write(AdditionalProperties.NULL)).toBeNull();
    expect(() => writer.write({} as never)).toThrow('Unsupported type');
  });

  test('writer facades dispatch every artifact kind and reject unsupported values', () => {
    const json = CedarWriters.json().getStrict();
    const yaml = CedarWriters.yaml().getStrict();
    const template = CedarBuilders.templateBuilder().build();
    const element = CedarBuilders.templateElementBuilder().build();
    const field = CedarBuilders.textFieldBuilder().build();

    expect(json.getWriterForArtifact(template)).toBeTruthy();
    expect(json.getWriterForArtifact(element)).toBeTruthy();
    expect(json.getWriterForArtifact(field)).toBeTruthy();
    expect(() => json.getWriterForArtifact({} as never)).toThrow('No JSON reader available');
    expect(() => json.getFieldWriterForType(CedarFieldType.NULL)).toThrow('No JSON writer found');
    expect(() => yaml.getFieldWriterForType(CedarFieldType.NULL)).toThrow('No YAML writer found');
    expect(() => json.getWriterForValueConstraint({ className: 'missing' } as never)).toThrow('No JSON writer found');
    expect(() => yaml.getWriterForValueConstraint({ className: 'missing' } as never)).toThrow('No YAML writer found');
  });

  // A template, an element and a field each have a name. Java cannot build a template or an element
  // without one, and both readers refuse a document that states `name: null`. The YAML writer wrote
  // exactly that, so it now refuses the artifact at any depth, as it refuses a nameless instance.
  describe('the YAML writer refuses a schema artifact that has no name', () => {
    const yaml = CedarWriters.yaml().getStrict();
    const named = <T extends { schema_name: string | null }>(artifact: T): T => {
      return ModelCopies.withChanges(artifact, { schema_name: 'Named' } as Partial<T>);
    };

    test.each([false, true])('a template, an element and a field (compact=%s)', (compact) => {
      let template = CedarBuilders.templateBuilder().build();
      const element = CedarBuilders.templateElementBuilder().build();
      const field = CedarBuilders.textFieldBuilder().build();
      const image = CedarBuilders.imageFieldBuilder().build();
      expect(() => yaml.getTemplateWriter().getAsYamlString(template, compact)).toThrow('A template must have a name.');
      expect(() => yaml.getTemplateWriter().getYamlAsJsonNode(template, compact)).toThrow('A template must have a name.');
      expect(() => yaml.getTemplateElementWriter().getAsYamlString(element, compact)).toThrow('An element must have a name.');
      expect(() => yaml.getFieldWriterForField(field).getAsYamlString(field, compact)).toThrow('A field must have a name.');
      expect(() => yaml.getFieldWriterForField(image).getAsYamlString(image, compact)).toThrow('A field must have a name.');
      expect(yaml.getTemplateWriter().getAsYamlString(named(template), compact)).toContain('name: "Named"');
      expect(yaml.getFieldWriterForField(field).getAsYamlString(named(field), compact)).toContain('name: "Named"');
    });

    test.each([false, true])('a nameless child, however deep (compact=%s)', (compact) => {
      const field = CedarBuilders.textFieldBuilder().build();
      const element = CedarBuilders.templateElementBuilder()
        .withSchemaName('Address')
        .addChild(field, field.createDeploymentBuilder('City').build())
        .build();
      let template = CedarBuilders.templateBuilder()
        .withSchemaName('Study')
        .addChild(element, element.createDeploymentBuilder('Address').build())
        .build();
      expect(() => yaml.getTemplateWriter().getAsYamlString(template, compact)).toThrow('A field must have a name.');
      expect(() => yaml.getTemplateElementWriter().getAsYamlString(element, compact)).toThrow('A field must have a name.');
      template = template.withChild(element.withChild(named(field), element.getChildInfo('City')!), template.getChildInfo('Address')!);
      expect(yaml.getTemplateWriter().getAsYamlString(template, compact)).toContain('key: "City"');
    });

    // An empty name is no name. Both readers refuse `name: ""`, and Java can no longer build a
    // template, an element or a field with one. A name of nothing but white space is one the
    // meta-schema admits and the readers accept, and it is written. No builder builds one, so the
    // artifacts here are given it as a reader gives it.
    test.each([false, true])('an empty name, however deep, and not one of white space (compact=%s)', (compact) => {
      const artifacts = (name: string) => ({
        template: CedarBuilders.templateBuilder().withSchemaName(name).build(),
        element: CedarBuilders.templateElementBuilder().withSchemaName(name).build(),
        field: CedarBuilders.textFieldBuilder().withSchemaName(name).build(),
        image: CedarBuilders.imageFieldBuilder().withSchemaName(name).build(),
      });
      const empty = artifacts('');
      expect(() => yaml.getTemplateWriter().getAsYamlString(empty.template, compact)).toThrow('A template must have a name.');
      expect(() => yaml.getTemplateWriter().getYamlAsJsonNode(empty.template, compact)).toThrow('A template must have a name.');
      expect(() => yaml.getTemplateElementWriter().getAsYamlString(empty.element, compact)).toThrow('An element must have a name.');
      expect(() => yaml.getFieldWriterForField(empty.field).getAsYamlString(empty.field, compact)).toThrow('A field must have a name.');
      expect(() => yaml.getFieldWriterForField(empty.image).getAsYamlString(empty.image, compact)).toThrow('A field must have a name.');

      const field = CedarBuilders.textFieldBuilder().withSchemaName('').build();
      const element = CedarBuilders.templateElementBuilder()
        .withSchemaName('Address')
        .addChild(field, field.createDeploymentBuilder('City').build())
        .build();
      let template = CedarBuilders.templateBuilder()
        .withSchemaName('Study')
        .addChild(element, element.createDeploymentBuilder('Address').build())
        .build();
      expect(() => yaml.getTemplateWriter().getAsYamlString(template, compact)).toThrow('A field must have a name.');
      expect(() => yaml.getTemplateElementWriter().getAsYamlString(element, compact)).toThrow('A field must have a name.');

      const blank = artifacts('Named');
      blank.template = blank.template.withChanges({ schema_name: ' ' });
      blank.element = blank.element.withChanges({ schema_name: ' ' });
      blank.field = blank.field.withChanges({ schema_name: ' ' });
      expect(yaml.getTemplateWriter().getAsYamlString(blank.template, compact)).toContain('name: " "');
      expect(yaml.getTemplateElementWriter().getAsYamlString(blank.element, compact)).toContain('name: " "');
      expect(yaml.getFieldWriterForField(blank.field).getAsYamlString(blank.field, compact)).toContain('name: " "');
    });
  });

  // A temporal field has a granularity. Java cannot build one without it, and both readers refuse a
  // document that states none. The builder still starts without one, and the writers left the key
  // out, so each writer now refuses the field at any depth.
  describe('the writers refuse a temporal field that has no granularity', () => {
    const REFUSAL = 'A temporal field must have a granularity.';
    const temporal = (granularity: TemporalGranularity | null) => {
      const builder = CedarBuilders.temporalFieldBuilder().withSchemaName('When').withTemporalType(TemporalType.DATE);
      return (granularity === null ? builder : builder.withTemporalGranularity(granularity)).build();
    };
    const nested = (field: TemporalField) => {
      const element = CedarBuilders.templateElementBuilder()
        .withSchemaName('Visit')
        .addChild(field, field.createDeploymentBuilder('When').build())
        .build();
      let template = CedarBuilders.templateBuilder()
        .withSchemaName('Study')
        .addChild(element, element.createDeploymentBuilder('Visit').build())
        .build();
      return { element, template };
    };

    test.each([
      ['strict', CedarWriters.json().getStrict()],
      ['February 2024', CedarWriters.json().getFebruary2024()],
    ])('the %s JSON writer, standalone and as a nested child', (_behavior, json) => {
      const field = temporal(null);
      const { element, template } = nested(field);
      expect(() => json.getFieldWriterForField(field).getAsJsonNode(field)).toThrow(REFUSAL);
      expect(() => json.getFieldWriterForField(field).getAsJsonString(field)).toThrow(REFUSAL);
      expect(() => json.getTemplateElementWriter().getAsJsonNode(element)).toThrow(REFUSAL);
      expect(() => json.getTemplateWriter().getAsJsonNode(template)).toThrow(REFUSAL);
      expect(() => json.getTemplateWriter().getAsJsonString(template)).toThrow(REFUSAL);
      const day = temporal(TemporalGranularity.DAY);
      expect(json.getFieldWriterForField(day).getAsJsonNode(day)).toHaveProperty('_ui.temporalGranularity', 'day');
      expect(json.getTemplateWriter().getAsJsonString(nested(day).template)).toContain('"temporalGranularity": "day"');
    });

    test.each([false, true])('the YAML writer, standalone and as a nested child (compact=%s)', (compact) => {
      const yaml = CedarWriters.yaml().getStrict();
      const field = temporal(null);
      const { element, template } = nested(field);
      expect(() => yaml.getFieldWriterForField(field).getAsYamlString(field, compact)).toThrow(REFUSAL);
      expect(() => yaml.getFieldWriterForField(field).getYamlAsJsonNode(field, ChildDeploymentInfo.empty(), compact)).toThrow(REFUSAL);
      expect(() => yaml.getTemplateElementWriter().getAsYamlString(element, compact)).toThrow(REFUSAL);
      expect(() => yaml.getTemplateWriter().getAsYamlString(template, compact)).toThrow(REFUSAL);
      expect(() => yaml.getTemplateWriter().getYamlAsJsonNode(template, compact)).toThrow(REFUSAL);
      const day = temporal(TemporalGranularity.DAY);
      expect(yaml.getFieldWriterForField(day).getAsYamlString(day, compact)).toContain('granularity: day');
      expect(yaml.getTemplateWriter().getAsYamlString(nested(day).template, compact)).toContain('granularity: day');
    });
  });

  test('controlled-term constraints have useful standalone JSON representations', () => {
    const writers = CedarWriters.json().getStrict();
    /*
     * Complete constraints, because the builders now refuse a partial one — a
     * constraint naming no ontology cannot be resolved by anything. Each was
     * built here with a single field set, which is what made the check worth
     * adding: this test wanted an object to hand a writer and the builders were
     * happy to supply an unusable one.
     *
     * The claims are unchanged. What each writer produces standing alone, and
     * that the two optional fields are omitted when unset, is the subject.
     */
    const branch = new ControlledTermBranchBuilder()
      .withName('branch')
      .withSource('DOID')
      .withAcronym('DOID')
      .withUri(new Iri('http://purl.obolibrary.org/obo/DOID_4'))
      .build();
    const clazz = new ControlledTermClassBuilder()
      .withLabel('class')
      .withPrefLabel('class')
      .withSource('DOID')
      .withType(BioportalTermType.ONTOLOGY_CLASS)
      .withUri(new Iri('http://purl.obolibrary.org/obo/DOID_4'))
      .build();
    const ontology = new ControlledTermOntologyBuilder()
      .withName('ontology')
      .withAcronym('DOID')
      .withUri(new Iri('https://data.bioontology.org/ontologies/DOID'))
      .build();
    const valueSet = new ControlledTermValueSetBuilder()
      .withName('values')
      .withVsCollection('CEDARVS')
      .withUri(new Iri('https://cadsr.nci.nih.gov/metadata/CADSR-VS/1'))
      .build();
    const action = new ControlledTermActionBuilder()
      .withAction('delete')
      .withSource('DOID')
      .withType(BioportalTermType.ONTOLOGY_CLASS)
      .withTermUri(new Iri('http://purl.obolibrary.org/obo/DOID_4'))
      .withSourceUri(new Iri('https://data.bioontology.org/ontologies/DOID'))
      .build();

    const branchJson = JSON.parse(
      (writers.getWriterForValueConstraint(branch) as JsonValueConstraintsBranchWriter).getAsJsonString(branch),
    );
    const classJson = JSON.parse((writers.getWriterForValueConstraint(clazz) as JsonValueConstraintsClassWriter).getAsJsonString(clazz));
    const ontologyJson = JSON.parse(
      (writers.getWriterForValueConstraint(ontology) as JsonValueConstraintsOntologyWriter).getAsJsonString(ontology),
    );
    const valueSetJson = JSON.parse(
      (writers.getWriterForValueConstraint(valueSet) as JsonValueConstraintsValueSetWriter).getAsJsonString(valueSet),
    );
    const actionJson = JSON.parse(
      (writers.getWriterForValueConstraint(action) as JsonValueConstraintsActionWriter).getAsJsonString(action),
    );

    expect(branchJson.name).toBe('branch');
    expect(classJson.label).toBe('class');
    expect(ontologyJson.name).toBe('ontology');
    expect(ontologyJson).not.toHaveProperty('numTerms');
    expect(valueSetJson.name).toBe('values');
    expect(actionJson.action).toBe('delete');
    expect(actionJson).not.toHaveProperty('to');
  });

  test('default child deployment and empty static content serialize without optional UI properties', () => {
    const json = CedarWriters.json().getStrict();
    const compatibilityJson = CedarWriters.json().getFebruary2024();
    const yaml = CedarWriters.yaml().getStrict();
    const text = CedarBuilders.textFieldBuilder().build();
    // The YAML writer refuses a nameless field, so the static fields written as YAML have names.
    const image = CedarBuilders.imageFieldBuilder().withSchemaName('Image').build();
    const richText = CedarBuilders.richTextFieldBuilder().withSchemaName('Text').build();
    const youtube = CedarBuilders.youtubeFieldBuilder().withSchemaName('Video').build();

    expect(json.getFieldWriterForField(text).getAsJsonNode(text)).toHaveProperty('_ui.inputType');
    const staticDeploymentJson = json.getFieldWriterForField(text).getAsJsonNode(text, ChildDeploymentInfoStatic.empty());
    expect(staticDeploymentJson._ui).not.toHaveProperty('hidden');
    expect(staticDeploymentJson._valueConstraints).not.toHaveProperty('requiredValue');
    expect(compatibilityJson.getFieldWriterForField(text).getAsJsonNode(text).properties).not.toHaveProperty('@language');
    expect(yaml.getFieldWriterForField(image).getYamlAsJsonNode(image)).not.toHaveProperty('content');
    expect(yaml.getFieldWriterForField(richText).getYamlAsJsonNode(richText)).not.toHaveProperty('content');

    const yamlYoutube: JsonNode = yaml.getFieldWriterForField(youtube).getYamlAsJsonNode(youtube);
    expect(yamlYoutube).not.toHaveProperty('content');
    expect(yamlYoutube).not.toHaveProperty('width');
    expect(yamlYoutube).not.toHaveProperty('height');

    const jsonYoutube: JsonNode = json.getFieldWriterForField(youtube).getAsJsonNode(youtube);
    expect(jsonYoutube._ui).not.toHaveProperty('content');
    expect(jsonYoutube._ui).not.toHaveProperty('size');
  });
});
