import {
  BiboStatus,
  BRANCH_OPERATORS,
  BranchOperator,
  BranchOperators,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermField,
  ControlledTermOntologyBuilder,
  DEFAULT_BRANCH_OPERATOR,
  Iri,
  isBranchOperator,
  JsonNode,
  TemplateField,
  ValueConstraint,
  ValueConstraintDatatype,
  ValueConstraintResolver,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';
import { SchemaArtifactValidator } from '../../../../../../src/schema';
import { ValueConstraintCodedEntryCodec } from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import {
  codedEntryEquals,
  ValueConstraintRules,
} from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/ValueConstraintRules';
import { ControlledTermBranch } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { JsonPath } from '../../../../../../src/org/metadatacenter/model/cedar/util/path/JsonPath';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';

const VC_ID = 'https://repo.metadatacenter.org/value-constraints/70000000-0000-4000-8000-000000000001';
const FIELD_ID = 'https://repo.metadatacenter.org/template-fields/70000000-0000-4000-8000-000000000002';
const CL_EPITHELIAL = 'http://purl.obolibrary.org/obo/CL_0000066';

const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();
const compactYamlReaders = CedarReaders.yaml().getStrictForCompact();

/** Values a branch operator must refuse: a different relation, misspellings, wrong case, and non-strings. */
const INVALID_OPERATORS: ReadonlyArray<unknown> = ['child-of', 'descendent-of', 'descendent-leaf', 'Is-A', 'is_a', '', 1, true, null, {}];
/** Values includeInactive must refuse: anything that is not a boolean. */
const INVALID_INCLUDE_INACTIVE: ReadonlyArray<unknown> = ['true', 'false', 1, 0, null, [], {}];

function branch(operator: BranchOperator | null = null): ControlledTermBranch {
  return new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withSourceSystem('bioportal')
    .withName('epithelial cell')
    .withUri(new Iri(CL_EPITHELIAL))
    .withMaxDepth(2)
    .withOperator(operator)
    .build();
}

function inlineField(operator: BranchOperator | null, includeInactive: boolean | null): ControlledTermField {
  const builder = CedarBuilders.controlledTermFieldBuilder()
    .withAtId(FIELD_ID)
    .withSchemaName('Cell type')
    .withSchemaDescription('The cell type observed.')
    .withDescription('Cell type field schema')
    .addBranch(branch(operator));
  if (includeInactive !== null) builder.withIncludeInactive(includeInactive);
  return builder.build();
}

function definition(operator: BranchOperator | null, includeInactive: boolean | null, version: string = '1.0.0'): ValueConstraint {
  const builder = CedarBuilders.valueConstraintBuilder()
    .withAtId(VC_ID)
    .withSchemaName('Epithelial cell types')
    .withSchemaDescription('Cell Ontology branch used for epithelial cell typing.')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion(version)
    .withDatatype(ValueConstraintDatatype.IRI)
    .addBranch(branch(operator));
  if (includeInactive !== null) builder.withIncludeInactive(includeInactive);
  return builder.build();
}

function fieldJson(field: TemplateField): JsonNode {
  return structuredClone(jsonWriters.getFieldWriterForField(field).getAsJsonNode(field));
}

function readJsonField(json: JsonNode): ControlledTermField {
  return jsonReaders.getTemplateFieldReader().readFromObject(json).field as ControlledTermField;
}

function fieldYaml(field: TemplateField): JsonNode {
  return YamlSourcePolicy.parse(yamlWriters.getFieldWriterForField(field).getAsYamlString(field)) as JsonNode;
}

function readYamlField(yaml: string): ControlledTermField {
  return yamlReaders.getTemplateFieldReader().readFromString(yaml).field as ControlledTermField;
}

function definitionJson(def: ValueConstraint): JsonNode {
  return structuredClone(jsonWriters.getValueConstraintWriter().getAsJsonNode(def));
}

function readJsonDefinition(json: JsonNode): ValueConstraint {
  return jsonReaders.getValueConstraintReader().readFromObject(json).valueConstraint;
}

function readYamlDefinition(yaml: string): ValueConstraint {
  return yamlReaders.getValueConstraintReader().readFromString(yaml).valueConstraint;
}

/** A YAML document with `key: value` inserted after the first line that starts with `after`. */
function withYamlLine(yaml: string, after: RegExp, line: string): string {
  const lines = yaml.split('\n');
  const index = lines.findIndex((candidate) => after.test(candidate));
  if (index < 0) throw new Error(`No line matches ${after}.`);
  lines.splice(index + 1, 0, line);
  return lines.join('\n');
}

const vcOf = (json: JsonNode): JsonNode => json._valueConstraints as JsonNode;
const branchesOf = (json: JsonNode): JsonNode[] => vcOf(json).branches as JsonNode[];
const valuesOf = (node: JsonNode): JsonNode[] => node.values as JsonNode[];

describe('Branch operators', () => {
  describe('the operator vocabulary', () => {
    it('lists exactly is-a, descendant-of and descendant-leaf, with is-a as the default', () => {
      expect(BRANCH_OPERATORS).toEqual(['is-a', 'descendant-of', 'descendant-leaf']);
      expect(BranchOperators).toEqual({ IS_A: 'is-a', DESCENDANT_OF: 'descendant-of', DESCENDANT_LEAF: 'descendant-leaf' });
      expect(DEFAULT_BRANCH_OPERATOR).toBe('is-a');
    });

    it.each(BRANCH_OPERATORS.map((op) => [op]))('recognizes %p', (op) => {
      expect(isBranchOperator(op)).toBe(true);
    });

    it.each(INVALID_OPERATORS.map((op) => [op]))('does not recognize %p', (op) => {
      expect(isBranchOperator(op)).toBe(false);
    });
  });

  describe('the model', () => {
    it.each(BRANCH_OPERATORS.map((op) => [op]))('holds a stated %p as both the operator and the effective operator', (op) => {
      const built = branch(op);
      expect(built.operator).toBe(op);
      expect(built.effectiveOperator).toBe(op);
    });

    it('holds an omitted operator as null and selects as is-a', () => {
      const built = new ControlledTermBranchBuilder()
        .withSource('Cell Ontology')
        .withAcronym('CL')
        .withName('epithelial cell')
        .withUri(new Iri(CL_EPITHELIAL))
        .build();
      expect(built.operator).toBeNull();
      expect(built.effectiveOperator).toBe('is-a');
    });

    it('resets a stated operator to null', () => {
      const built = new ControlledTermBranchBuilder()
        .withSource('Cell Ontology')
        .withAcronym('CL')
        .withName('epithelial cell')
        .withUri(new Iri(CL_EPITHELIAL))
        .withOperator('descendant-of')
        .withOperator(null)
        .build();
      expect(built.operator).toBeNull();
    });

    it.each(INVALID_OPERATORS.filter((op) => op !== null).map((op) => [op]))('refuses to build with %p', (op) => {
      expect(() => new ControlledTermBranchBuilder().withOperator(op as BranchOperator)).toThrow(/Invalid branch operator/);
    });

    it('distinguishes branches by operator, and an omitted operator from an explicit is-a', () => {
      expect(codedEntryEquals(branch('descendant-of'), branch('descendant-of'))).toBe(true);
      expect(codedEntryEquals(branch(null), branch(null))).toBe(true);
      expect(codedEntryEquals(branch('descendant-of'), branch('descendant-leaf'))).toBe(false);
      expect(codedEntryEquals(branch(null), branch('is-a'))).toBe(false);
    });

    it('keeps the operator through a rules clone', () => {
      const rules = definition('descendant-leaf', null).rules;
      const clone = rules.clone();
      expect(clone.branches[0].operator).toBe('descendant-leaf');
      expect(clone.equals(rules)).toBe(true);
    });
  });

  describe('an inline controlled-term field', () => {
    it.each(BRANCH_OPERATORS.map((op) => [op]))('writes and reads %p in JSON-LD', (op) => {
      const field = inlineField(op, null);
      const json = fieldJson(field);
      expect(branchesOf(json)[0].operator).toBe(op);
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(true);
      const reRead = readJsonField(json);
      expect(reRead.valueConstraints.branches[0].operator).toBe(op);
      expect(fieldJson(reRead)).toEqual(json);
    });

    it.each(BRANCH_OPERATORS.map((op) => [op]))('writes and reads %p in YAML', (op) => {
      const field = inlineField(op, null);
      const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
      expect(valuesOf(fieldYaml(field))[0].operator).toBe(op);
      const reRead = readYamlField(yaml);
      expect(reRead.valueConstraints.branches[0].operator).toBe(op);
      expect(yamlWriters.getFieldWriterForField(reRead).getAsYamlString(reRead)).toBe(yaml);
      expect(vcOf(fieldJson(reRead))).toEqual(vcOf(fieldJson(field)));
    });

    it('omits an unstated operator from JSON-LD and YAML, and reads it back as null', () => {
      const field = inlineField(null, null);
      const json = fieldJson(field);
      expect(Object.hasOwn(branchesOf(json)[0], 'operator')).toBe(false);
      expect(Object.hasOwn(valuesOf(fieldYaml(field))[0], 'operator')).toBe(false);
      expect(readJsonField(json).valueConstraints.branches[0].operator).toBeNull();
      const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
      expect(readYamlField(yaml).valueConstraints.branches[0].effectiveOperator).toBe('is-a');
    });

    it.each(INVALID_OPERATORS.map((op) => [op]))('refuses %p in JSON-LD', (op) => {
      const json = fieldJson(inlineField(null, null));
      branchesOf(json)[0].operator = op as never;
      expect(() => readJsonField(json)).toThrow(/Invalid branch operator .* at \/_valueConstraints\/branches\/0\/operator/);
    });

    it('refuses an invalid operator in JSON-LD with the meta-schema too', () => {
      const json = fieldJson(inlineField(null, null));
      branchesOf(json)[0].operator = 'child-of';
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(false);
    });

    it.each([['child-of'], ['descendent-of'], ['"Is-A"'], ['1'], ['true'], ['[is-a]']])('refuses operator: %s in YAML', (spelled) => {
      const field = inlineField(null, null);
      const yaml = withYamlLine(
        yamlWriters.getFieldWriterForField(field).getAsYamlString(field),
        /termMaxDepth:/,
        `    operator: ${spelled}`,
      );
      expect(() => readYamlField(yaml)).toThrow(/Invalid branch operator .* at \/values\/0\/operator/);
    });
  });

  describe('a standalone value constraint', () => {
    it.each(BRANCH_OPERATORS.map((op) => [op]))('writes and reads %p in JSON and full, compact and minimal YAML', (op) => {
      const def = definition(op, null);
      const json = definitionJson(def);
      expect(valuesOf(vcOf(json))[0].operator).toBe(op);
      expect(SchemaArtifactValidator.validate(json, 'value-constraint').canSave).toBe(true);
      expect(readJsonDefinition(json).equals(def)).toBe(true);

      const writer = yamlWriters.getValueConstraintWriter();
      const full = writer.getAsYamlString(def, false);
      expect(valuesOf(YamlSourcePolicy.parse(full) as JsonNode)[0].operator).toBe(op);
      expect(readYamlDefinition(full).equals(def)).toBe(true);
      expect(
        compactYamlReaders
          .getValueConstraintReader()
          .readFromString(writer.getAsYamlString(def, true))
          .valueConstraint.rules.equals(def.rules),
      ).toBe(true);
      expect(
        compactYamlReaders
          .getValueConstraintReader()
          .readFromString(writer.getAsMinimalYamlString(def))
          .valueConstraint.rules.equals(def.rules),
      ).toBe(true);
    });

    it('omits an unstated operator', () => {
      const def = definition(null, null);
      expect(Object.hasOwn(valuesOf(vcOf(definitionJson(def)))[0], 'operator')).toBe(false);
      const full = yamlWriters.getValueConstraintWriter().getAsYamlString(def, false);
      expect(Object.hasOwn(valuesOf(YamlSourcePolicy.parse(full) as JsonNode)[0], 'operator')).toBe(false);
      expect(readYamlDefinition(full).rules.branches[0].operator).toBeNull();
    });

    it.each(INVALID_OPERATORS.map((op) => [op]))('refuses %p in JSON', (op) => {
      const json = definitionJson(definition(null, null));
      valuesOf(vcOf(json))[0].operator = op as never;
      expect(() => readJsonDefinition(json)).toThrow(/Invalid branch operator .* at \/_valueConstraints\/values\/0\/operator/);
    });

    it.each(INVALID_OPERATORS.map((op) => [op]))('refuses %p through the shared codec in either format', (op) => {
      for (const format of ['json', 'yaml'] as const) {
        const entry = {
          type: 'branch',
          ...(format === 'yaml'
            ? { vocabulary: { acronym: 'CL', system: 'bioportal', name: 'Cell Ontology' } }
            : { sourceAcronym: 'CL', sourceName: 'Cell Ontology' }),
          termBaseIri: CL_EPITHELIAL,
          termBaseLabel: 'epithelial cell',
          termMaxDepth: 0,
          operator: op,
        };
        expect(() => ValueConstraintCodedEntryCodec.readEntry(entry, new JsonPath('values', 0), format)).toThrow(
          /Invalid branch operator .* at \/values\/0\/operator/,
        );
      }
    });

    it('refuses an invalid operator in YAML', () => {
      const full = yamlWriters.getValueConstraintWriter().getAsYamlString(definition(null, null), false);
      expect(() => readYamlDefinition(withYamlLine(full, /termMaxDepth:/, '    operator: descendent-leaf'))).toThrow(
        /Invalid branch operator/,
      );
    });
  });
});

describe('includeInactive', () => {
  describe('an inline controlled-term field', () => {
    it('writes true in JSON-LD and YAML, and reads it back', () => {
      const field = inlineField('descendant-of', true);
      expect(field.valueConstraints.includeInactive).toBe(true);

      const json = fieldJson(field);
      expect(vcOf(json).includeInactive).toBe(true);
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(true);
      expect(readJsonField(json).valueConstraints.includeInactive).toBe(true);

      const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
      expect(fieldYaml(field).includeInactive).toBe(true);
      const fromYaml = readYamlField(yaml);
      expect(fromYaml.valueConstraints.includeInactive).toBe(true);
      expect(vcOf(fieldJson(fromYaml))).toEqual(vcOf(json));
    });

    it('defaults to false and writes nothing when false', () => {
      for (const field of [inlineField(null, null), inlineField(null, false)]) {
        expect(field.valueConstraints.includeInactive).toBe(false);
        const json = fieldJson(field);
        expect(Object.hasOwn(vcOf(json), 'includeInactive')).toBe(false);
        expect(Object.hasOwn(fieldYaml(field), 'includeInactive')).toBe(false);
        expect(readJsonField(json).valueConstraints.includeInactive).toBe(false);
      }
    });

    it('reads an explicit false in JSON-LD and YAML, and writes it as an absent key', () => {
      const field = inlineField(null, null);
      const json = fieldJson(field);
      vcOf(json).includeInactive = false;
      const fromJson = readJsonField(json);
      expect(fromJson.valueConstraints.includeInactive).toBe(false);
      expect(Object.hasOwn(vcOf(fieldJson(fromJson)), 'includeInactive')).toBe(false);

      const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field) + 'includeInactive: false\n';
      expect(readYamlField(yaml).valueConstraints.includeInactive).toBe(false);
    });

    it.each(INVALID_INCLUDE_INACTIVE.map((value) => [value]))('refuses %p in JSON-LD', (value) => {
      const json = fieldJson(inlineField(null, null));
      vcOf(json).includeInactive = value as never;
      expect(() => readJsonField(json)).toThrow(/Invalid includeInactive .* at \/_valueConstraints\/includeInactive/);
    });

    it.each([['"true"'], ['1'], ['yes-please'], ['[true]']])('refuses includeInactive: %s in YAML', (spelled) => {
      const field = inlineField(null, null);
      const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field) + `includeInactive: ${spelled}\n`;
      expect(() => readYamlField(yaml)).toThrow(/includeInactive/);
    });

    it.each([[true], [false]])('refuses includeInactive: %p on a text field, alone or inside a template', (value) => {
      const text = CedarBuilders.textFieldBuilder()
        .withSchemaName('Notes')
        .withSchemaDescription('Free text.')
        .withDescription('Notes field schema')
        .build();
      const json = fieldJson(text);
      vcOf(json).includeInactive = value;
      const report = SchemaArtifactValidator.validate(json, 'field');
      expect(report.canSave).toBe(false);
      expect(report.findings.map((finding) => finding.path)).toContain('/_valueConstraints/includeInactive');

      const template = CedarBuilders.templateBuilder()
        .withSchemaName('Observation')
        .withSchemaDescription('An observation.')
        .withDescription('Observation template schema')
        .addChild(text, text.createDeploymentBuilder('Notes').withIri('https://schema.metadatacenter.org/properties/notes').build())
        .build();
      const templateJson = structuredClone(jsonWriters.getTemplateWriter().getAsJsonNode(template));
      const notes = (templateJson.properties as JsonNode).Notes as JsonNode;
      vcOf(notes).includeInactive = value;
      const nested = SchemaArtifactValidator.validate(templateJson, 'template');
      expect(nested.canSave).toBe(false);
      expect(nested.findings.map((finding) => finding.path)).toContain('/properties/Notes/_valueConstraints/includeInactive');
    });

    it('accepts includeInactive on a controlled-term field inside a template', () => {
      const cellType = inlineField('descendant-leaf', true);
      const template = CedarBuilders.templateBuilder()
        .withSchemaName('Observation')
        .withSchemaDescription('An observation.')
        .withDescription('Observation template schema')
        .addChild(
          cellType,
          cellType.createDeploymentBuilder('Cell type').withIri('https://schema.metadatacenter.org/properties/cell-type').build(),
        )
        .build();
      const templateJson = jsonWriters.getTemplateWriter().getAsJsonNode(template);
      expect(SchemaArtifactValidator.validate(templateJson, 'template').findings).toEqual([]);
    });

    it('cannot be combined with a value constraint reference', () => {
      const builder = CedarBuilders.controlledTermFieldBuilder()
        .withSchemaName('Cell type')
        .withSchemaDescription('The cell type observed.')
        .withDescription('Cell type field schema')
        .withIncludeInactive(true)
        .withValueConstraintRef(definition(null, null).toReference());
      expect(() => builder.build()).toThrow(/Cannot combine inline controlled-term rules with a value constraint reference/);
    });
  });

  describe('a standalone value constraint', () => {
    it('writes true in JSON and full, compact and minimal YAML, and reads it back', () => {
      const def = definition('descendant-leaf', true);
      expect(def.rules.includeInactive).toBe(true);

      const json = definitionJson(def);
      expect(vcOf(json).includeInactive).toBe(true);
      expect(SchemaArtifactValidator.validate(json, 'value-constraint').canSave).toBe(true);
      expect(readJsonDefinition(json).equals(def)).toBe(true);

      const writer = yamlWriters.getValueConstraintWriter();
      const full = writer.getAsYamlString(def, false);
      expect((YamlSourcePolicy.parse(full) as JsonNode).includeInactive).toBe(true);
      expect(readYamlDefinition(full).equals(def)).toBe(true);
      const compact = compactYamlReaders.getValueConstraintReader().readFromString(writer.getAsYamlString(def, true)).valueConstraint;
      expect(compact.rules.includeInactive).toBe(true);
      expect(compact.rules.equals(def.rules)).toBe(true);
      const minimal = compactYamlReaders.getValueConstraintReader().readFromString(writer.getAsMinimalYamlString(def)).valueConstraint;
      expect(minimal.rules.equals(def.rules)).toBe(true);
    });

    it('defaults to false and writes nothing when false', () => {
      for (const def of [definition(null, null), definition(null, false)]) {
        expect(def.rules.includeInactive).toBe(false);
        expect(Object.hasOwn(vcOf(definitionJson(def)), 'includeInactive')).toBe(false);
        const full = yamlWriters.getValueConstraintWriter().getAsYamlString(def, false);
        expect(Object.hasOwn(YamlSourcePolicy.parse(full) as JsonNode, 'includeInactive')).toBe(false);
      }
    });

    it('reads an explicit false in JSON and YAML', () => {
      const def = definition(null, null);
      const json = definitionJson(def);
      vcOf(json).includeInactive = false;
      const fromJson = readJsonDefinition(json);
      expect(fromJson.rules.includeInactive).toBe(false);
      expect(fromJson.equals(def)).toBe(true);

      const full = yamlWriters.getValueConstraintWriter().getAsYamlString(def, false) + 'includeInactive: false\n';
      expect(readYamlDefinition(full).equals(def)).toBe(true);
    });

    it('distinguishes rules by includeInactive', () => {
      expect(definition(null, true).rules.equals(definition(null, false).rules)).toBe(false);
      expect(definition(null, true).rules.clone().includeInactive).toBe(true);
    });

    it.each(INVALID_INCLUDE_INACTIVE.map((value) => [value]))('refuses %p in JSON', (value) => {
      const json = definitionJson(definition(null, null));
      vcOf(json).includeInactive = value as never;
      expect(() => readJsonDefinition(json)).toThrow(/includeInactive/);
    });

    it.each([['"true"'], ['1'], ['null'], ['[true]']])('refuses includeInactive: %s in YAML', (spelled) => {
      const full = yamlWriters.getValueConstraintWriter().getAsYamlString(definition(null, null), false) + `includeInactive: ${spelled}\n`;
      expect(() => readYamlDefinition(full)).toThrow();
    });

    it('refuses a non-boolean value in the rules model', () => {
      expect(
        () => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: [branch()], includeInactive: 'true' as never }),
      ).toThrow(/includeInactive must be a boolean/);
    });

    const NON_IRI: ReadonlyArray<[string, ValueConstraintDatatype]> = [
      ['xsd:string', ValueConstraintDatatype.STRING],
      ['xsd:decimal', ValueConstraintDatatype.forValue('xsd:decimal')],
      ['xsd:date', ValueConstraintDatatype.DATE],
      ['xsd:duration', ValueConstraintDatatype.forValue('xsd:duration')],
      ['xsd:boolean', ValueConstraintDatatype.forValue('xsd:boolean')],
    ];

    describe.each(NON_IRI)('on an %s definition', (_label, datatype) => {
      const plain = (): ValueConstraint =>
        CedarBuilders.valueConstraintBuilder()
          .withAtId(VC_ID)
          .withSchemaName('Not coded')
          .withSchemaDescription('A definition that selects no terms.')
          .withStatus(BiboStatus.PUBLISHED)
          .withVersion('1.0.0')
          .withDatatype(datatype)
          .build();

      it('refuses true in the builder', () => {
        const builder = CedarBuilders.valueConstraintBuilder()
          .withSchemaName('Not coded')
          .withSchemaDescription('A definition that selects no terms.')
          .withDatatype(datatype)
          .withIncludeInactive(true);
        expect(() => builder.build()).toThrow(/includeInactive is permitted only on an IRI value constraint/);
      });

      it.each([[true], [false]])('refuses includeInactive: %p in JSON', (value) => {
        const json = definitionJson(plain());
        vcOf(json).includeInactive = value;
        expect(() => readJsonDefinition(json)).toThrow(/Unexpected key "includeInactive"/);
        expect(SchemaArtifactValidator.validate(json, 'value-constraint').canSave).toBe(false);
      });

      it.each([['true'], ['false']])('refuses includeInactive: %s in YAML', (spelled) => {
        const full = yamlWriters.getValueConstraintWriter().getAsYamlString(plain(), false) + `includeInactive: ${spelled}\n`;
        expect(() => readYamlDefinition(full)).toThrow(/includeInactive/);
      });
    });
  });

  describe('a bound field', () => {
    const def = definition('descendant-of', true);
    const registry = () => ValueConstraintResolver.registryFrom([def]);

    function bound(): ControlledTermField {
      return CedarBuilders.controlledTermFieldBuilder()
        .withAtId(FIELD_ID)
        .withSchemaName('Cell type')
        .withSchemaDescription('The cell type observed.')
        .withDescription('Cell type field schema')
        .withBoundValueConstraint(def)
        .build();
    }

    it('projects includeInactive and the branch operator from the definition', () => {
      const field = bound();
      expect(field.valueConstraints.includeInactive).toBe(true);
      expect(field.valueConstraints.branches[0].operator).toBe('descendant-of');

      const unresolved = CedarBuilders.controlledTermFieldBuilder()
        .withSchemaName('Cell type')
        .withSchemaDescription('The cell type observed.')
        .withDescription('Cell type field schema')
        .withValueConstraintRef(def.toReference())
        .build();
      const resolved = ValueConstraintResolver.resolveField(unresolved, registry());
      expect(resolved.valueConstraints.includeInactive).toBe(true);
      expect(resolved.valueConstraints.branches[0].operator).toBe('descendant-of');
    });

    it('writes the projected snapshot in JSON-LD, which the validator accepts and verification confirms', () => {
      const json = fieldJson(bound());
      expect(vcOf(json).includeInactive).toBe(true);
      expect(branchesOf(json)[0].operator).toBe('descendant-of');
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(true);
      expect(() => ValueConstraintResolver.verifyFieldProjection(readJsonField(json), registry())).not.toThrow();
    });

    it('writes no projected rules in YAML, and resolves them back from the definition', () => {
      const yaml = yamlWriters.getFieldWriterForField(bound()).getAsYamlString(bound());
      expect(Object.hasOwn(YamlSourcePolicy.parse(yaml) as JsonNode, 'includeInactive')).toBe(false);
      const resolved = ValueConstraintResolver.resolveField(readYamlField(yaml), registry());
      expect(resolved.valueConstraints.includeInactive).toBe(true);
    });

    it('refuses includeInactive stated on a YAML field bound to a definition', () => {
      const yaml = yamlWriters.getFieldWriterForField(bound()).getAsYamlString(bound()) + 'includeInactive: true\n';
      expect(() => readYamlField(yaml)).toThrow(/includeInactive/);
    });

    it.each([
      ['removed', (vc: JsonNode) => delete vc.includeInactive],
      ['set to false', (vc: JsonNode) => (vc.includeInactive = false)],
    ])('detects a snapshot whose includeInactive was %s', (_label, tamper) => {
      const json = fieldJson(bound());
      tamper(vcOf(json));
      const error = (() => {
        try {
          ValueConstraintResolver.verifyFieldProjection(readJsonField(json), registry());
        } catch (e) {
          return e;
        }
        return null;
      })();
      expect(error).toBeInstanceOf(ValueConstraintVerificationError);
      expect((error as ValueConstraintVerificationError).path).toBe('/_valueConstraints/includeInactive');
    });

    it.each([
      ['changed', (b: JsonNode) => (b.operator = 'descendant-leaf')],
      ['removed', (b: JsonNode) => delete b.operator],
    ])('detects a snapshot whose branch operator was %s', (_label, tamper) => {
      const json = fieldJson(bound());
      tamper(branchesOf(json)[0]);
      expect(() => ValueConstraintResolver.verifyFieldProjection(readJsonField(json), registry())).toThrow(
        expect.objectContaining({ path: '/_valueConstraints/branches' }),
      );
    });

    it('detects a snapshot that admits inactive terms the definition excludes', () => {
      const strict = definition('descendant-of', false, '2.0.0');
      const json = fieldJson(bound());
      json._valueConstraintRef = { id: VC_ID, version: '2.0.0' };
      expect(() =>
        ValueConstraintResolver.verifyFieldProjection(readJsonField(json), ValueConstraintResolver.registryFrom([strict])),
      ).toThrow(expect.objectContaining({ path: '/_valueConstraints/includeInactive' }));
    });
  });
});

describe('golden fixtures without either key', () => {
  it('round-trip a branch and an ontology with neither key unchanged', () => {
    const field = CedarBuilders.controlledTermFieldBuilder()
      .withSchemaName('Cell type')
      .withSchemaDescription('The cell type observed.')
      .withDescription('Cell type field schema')
      .addBranch(branch())
      .addOntology(
        new ControlledTermOntologyBuilder()
          .withAcronym('CL')
          .withName('Cell Ontology')
          .withUri(new Iri('https://data.bioontology.org/ontologies/CL'))
          .build(),
      )
      .build();
    const json = fieldJson(field);
    const text = JSON.stringify(json);
    expect(text).not.toContain('"operator"');
    expect(text).not.toContain('"includeInactive"');
    expect(fieldJson(readJsonField(json))).toEqual(json);
  });
});
