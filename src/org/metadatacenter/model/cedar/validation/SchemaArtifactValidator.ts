import { JsonTemplateInstanceContent } from '../util/serialization/JsonTemplateInstanceContent';
import { Annotations } from '../annotation/Annotations';
import { DurationPolicy, durationKeys } from '../../../policy/DurationPolicy';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { TemporalDefaultPolicy } from '../../../policy/TemporalDefaultPolicy';
import { SemVer } from '../types/wrapped-types/SemVer';
import { SchemaVersionValues } from '../types/wrapped-types/SchemaVersion';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import * as schemas from './generated/artifact-schemas';
import { ExactDecimal } from '../../../policy/NumericPolicy';
import { ValidationFinding, ValidationPolicy, ValidationSummary } from '../../../policy/ValidationPolicy';
import { SchemaValuePolicy } from '../../../policy/SchemaValuePolicy';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { TextPolicy } from '../../../policy/TextPolicy';
import { VocabularySystem } from '../../../policy/VocabularySystem';
import { ReservedNames } from '../ReservedNames';
import { ChoiceDefaultValueValidator } from '../field/ChoiceDefaultValueValidator';
import { CodedEntries } from './CodedEntries';

export type SchemaArtifactKind = 'template' | 'element' | 'field' | 'value-constraint';
type ObjectNode = Record<string, unknown>;
const object = (value: unknown): value is ObjectNode => value !== null && typeof value === 'object' && !Array.isArray(value);
/** A child's definition: the declaration itself, or the items of a repeated child's list. */
const definition = (declared: unknown): ObjectNode | null =>
  !object(declared) ? null : object(declared.items) ? declared.items : declared;
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const core = 'https://schema.metadatacenter.org/core/';
const temporalTypes: ReadonlySet<string> = new Set(['xsd:date', 'xsd:time', 'xsd:dateTime']);
const iriInputs = new Set(['link', 'ext-orcid', 'ext-ror', 'ext-pfas', 'ext-rrid', 'ext-pubmed', 'ext-nih-grant-id', 'ext-doi']);
const choiceInputs: ReadonlySet<string> = new Set(['radio', 'checkbox', 'list']);
const termConstraintKeys = ['ontologies', 'classes', 'branches', 'valueSets', 'values'] as const;
/** The lists of a field or a definition whose entries choose terms. A nonempty `valueSets` is refused. */
const termLists = ['ontologies', 'branches', 'classes', 'values', 'exclude'] as const;
const isIriField = (node: ObjectNode): boolean => {
  const input = object(node._ui) ? text(node._ui.inputType) : '';
  if (iriInputs.has(input)) return true;
  if (input !== 'textfield') return false;
  if (object(node._valueConstraints)) {
    for (const key of termConstraintKeys) {
      const value = node._valueConstraints[key];
      if (Array.isArray(value) && value.length > 0) return true;
    }
  }
  return Object.hasOwn(node, '_valueConstraintRef') && object(node.properties) && Object.hasOwn(node.properties, '@id');
};

/**
 * Checks the JSON that will be sent, before a model reader can normalize or omit unsupported content.
 * Structural rules are compiled from Java's meta-schemas. This does not replace the server's reader
 * or terminology checks; the conformance gate exercises both readers against the same payload.
 */
export class SchemaArtifactValidator {
  static readonly schemaDigests = schemas.schemaDigests;

  static validate(source: unknown, kind?: SchemaArtifactKind): ValidationSummary {
    const findings = this.structure(source, kind).findings;
    if (!findings.length) {
      if (object(source) && source['@type'] === core + 'ValueConstraint') this.definitionRules(source, findings);
      else SchemaValuePolicy.visit(source, '', findings);
    }
    return ValidationPolicy.summarize(findings, 'template');
  }

  static structure(source: unknown, kind?: SchemaArtifactKind): ValidationSummary {
    const findings: ValidationFinding[] = [];
    try {
      const node = source as ObjectNode;
      if (!object(node)) throw new Error('Expected a template, element, field or value constraint.');
      const wrapped = node.type === 'array' && object(node.items) && node.items['@type'] === core + 'TemplateField';
      if (
        wrapped &&
        !['checkbox', 'attribute-value'].includes(
          String((node.items as ObjectNode)._ui && ((node.items as ObjectNode)._ui as ObjectNode).inputType),
        )
      )
        throw new Error('This standalone field must use an object schema.');
      const inferred =
        node['@type'] === core + 'ValueConstraint'
          ? 'value-constraint'
          : wrapped
            ? 'field'
            : node['@type'] === core + 'Template'
              ? 'template'
              : node['@type'] === core + 'TemplateElement'
                ? 'element'
                : [core + 'TemplateField', core + 'StaticTemplateField'].includes(String(node['@type']))
                  ? 'field'
                  : undefined;
      if (!inferred || (kind && kind !== inferred)) throw new Error('The artifact type does not match the requested schema artifact.');
      const view = this.schemaView(source);
      const check =
        inferred === 'value-constraint'
          ? schemas.valueConstraint
          : wrapped
            ? schemas.multiple
            : inferred === 'template'
              ? schemas.template
              : inferred === 'element'
                ? schemas.element
                : node['@type'] === core + 'StaticTemplateField'
                  ? schemas.staticField
                  : isIriField(node)
                    ? schemas.iri
                    : schemas.literal;
      if (!check(view)) {
        const seen = new Set<string>();
        for (const error of this.explain(view, [...(check.errors ?? [])])) {
          const property = error.params.additionalProperty ?? error.params.missingProperty;
          const path = property ? ValidationPolicy.child(error.instancePath, property) : error.instancePath;
          const key = path + ':' + error.keyword;
          if (seen.has(key)) continue;
          seen.add(key);
          findings.push(ValidationPolicy.finding('schema.' + error.keyword, path, error.message ?? 'Invalid schema artifact.'));
        }
      }
      this.occurrences(source, '', findings);
      if (wrapped) this.attributeValueMinimum(node, node.items as ObjectNode, '', findings);
      this.serverRules(node, inferred, findings);
    } catch (error) {
      findings.push(ValidationPolicy.finding('schema.invalid', '', error instanceof Error ? error.message : 'Invalid schema artifact.'));
    }
    return ValidationPolicy.summarize(findings, 'template');
  }

  // A failed oneOf emits failures for every alternative, including irrelevant field types.
  // Keep the full canonical verdict, but replace a failing typed child's alternatives with that
  // child's own diagnostics. A valid child never hides a parent/wrapper defect.
  private static explain(view: unknown, errors: schemas.SchemaError[]): schemas.SchemaError[] {
    if (!object(view)) return errors;
    // A Boolean literal has its own property and constraint schema. Only diagnose the
    // declared alternative, retaining unrelated failures from the common field schema.
    if (
      view['@type'] === core + 'TemplateField' &&
      object(view._ui) &&
      errors.some((error) => error.instancePath === '' && error.keyword === 'anyOf')
    ) {
      const diagnostic = view._ui.inputType === 'boolean' ? schemas.booleanDiagnostic : schemas.otherLiteralDiagnostic;
      if (!diagnostic(view) && diagnostic.errors?.length) errors = [...diagnostic.errors];
    }
    // Within the non-Boolean branch, distinguish Duration rules from ordinary literal rules.
    if (
      view['@type'] === core + 'TemplateField' &&
      object(view._ui) &&
      object(view._valueConstraints) &&
      errors.some((error) => error.instancePath === '/_valueConstraints' && error.keyword === 'oneOf')
    ) {
      const check = view._ui.inputType === 'duration' ? schemas.durationRules : schemas.literalRules;
      if (!check(view._valueConstraints)) return this.replaceErrors(errors, '/_valueConstraints', check.errors ?? []);
    }
    const children: [string, unknown][] =
      view.type === 'array'
        ? [['/items', view.items]]
        : [core + 'Template', core + 'TemplateElement'].includes(String(view['@type'])) && object(view.properties)
          ? Object.entries(view.properties).map(([key, child]) => [ValidationPolicy.child('/properties', key), child])
          : [];
    for (const [path, child] of children) {
      if (!object(child)) continue;
      const type = child['@type'],
        input = object(child._ui) ? child._ui.inputType : undefined;
      const check =
        child.type === 'array'
          ? schemas.multipleChild
          : type === core + 'TemplateElement'
            ? schemas.element
            : type === core + 'StaticTemplateField'
              ? schemas.staticField
              : type !== core + 'TemplateField'
                ? undefined
                : input === 'attribute-value'
                  ? schemas.attributeField
                  : isIriField(child)
                    ? schemas.iri
                    : schemas.literal;
      if (!check || check(child)) continue;
      const specific = this.explain(child, [...(check.errors ?? [])]);
      errors = this.replaceErrors(errors, path, specific);
    }
    return errors;
  }

  private static replaceErrors(errors: schemas.SchemaError[], path: string, specific: schemas.SchemaError[]): schemas.SchemaError[] {
    if (!specific.length) return errors;
    const others = errors.filter((error) => error.instancePath !== path && !error.instancePath.startsWith(path + '/'));
    return others.concat(specific.map((error) => ({ ...error, instancePath: path + error.instancePath })));
  }

  // The schema describes numeric *shapes*. Keep the original exact atoms for value-policy checks;
  // only this disposable view uses JS numbers. Reader-size limits are checked against the originals.
  // Copy-on-write: subtrees without ExactDecimal atoms are returned as-is without allocation.
  private static schemaView(value: unknown, ancestors = new Set<object>()): unknown {
    if (ExactDecimal.isExact(value)) return Number(String(value));
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Nonfinite JSON number.');
    if (value === null || typeof value !== 'object') return value;
    if (ancestors.has(value)) throw new Error('A schema artifact cannot contain a cycle.');
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        let copy: unknown[] | null = null;
        for (let i = 0; i < value.length; i++) {
          const item = value[i];
          const converted = this.schemaView(item, ancestors);
          if (copy !== null) {
            copy[i] = converted;
          } else if (converted !== item) {
            copy = value.slice(0, i);
            copy[i] = converted;
          }
        }
        return copy ?? value;
      }
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record);
      let copy: Record<string, unknown> | null = null;
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        const item = record[key];
        const converted = this.schemaView(item, ancestors);
        if (copy !== null) {
          if (key === '__proto__')
            Object.defineProperty(copy, key, { value: converted, enumerable: true, writable: true, configurable: true });
          else copy[key] = converted;
        } else if (converted !== item) {
          copy = {};
          for (let j = 0; j < i; j++) {
            const k = keys[j];
            if (k === '__proto__')
              Object.defineProperty(copy, k, { value: record[k], enumerable: true, writable: true, configurable: true });
            else copy[k] = record[k];
          }
          if (key === '__proto__')
            Object.defineProperty(copy, key, { value: converted, enumerable: true, writable: true, configurable: true });
          else copy[key] = converted;
        }
      }
      return copy ?? value;
    } finally {
      ancestors.delete(value);
    }
  }

  private static occurrences(value: unknown, path: string, findings: ValidationFinding[]): void {
    if (!object(value)) return;
    if (value.type === 'array') {
      for (const key of ['minItems', 'maxItems']) {
        const bound = value[key];
        if (bound !== undefined && (typeof bound !== 'number' || !Number.isInteger(bound) || bound < 0 || bound > 2147483647))
          findings.push(
            ValidationPolicy.finding(
              'schema.occurrences',
              path + '/' + key,
              'Occurrence limits must be integers between 0 and 2147483647.',
            ),
          );
      }
      this.occurrences(value.items, path + '/items', findings);
    } else if ([core + 'Template', core + 'TemplateElement'].includes(String(value['@type'])) && object(value.properties)) {
      for (const [key, child] of Object.entries(value.properties))
        this.occurrences(child, ValidationPolicy.child(path + '/properties', key), findings);
    }
  }
  /**
   * What the server's validator asks of a schema artifact beyond its meta-schema, as Java's
   * `CedarValidator` asks it. A child's key becomes a property of every instance, so it may not be
   * blank or a name `ReservedNames` keeps for instance metadata. A version must be one
   * `ResourceVersion` can hold. Wherever the artifact names another resource, the IRI must be absolute,
   * which `format: uri` does not require: its own `@id`, a previous version, `pav:derivedFrom` at any
   * depth, each child's property IRI, the terms its constraints name and an IRI default.
   */
  private static serverRules(node: ObjectNode, kind: SchemaArtifactKind, findings: ValidationFinding[]): void {
    if (kind === 'template' || kind === 'element') {
      this.propertyIris(node, '', findings);
      this.childKeys(node, kind === 'template', '', findings);
      this.inherentlyMultiple(node, '', findings);
    }
    this.derivedFrom(node, [], findings);
    this.annotations(node, '', false, findings);
    this.iriDefaults(node, '', findings);
    this.fieldInstanceTypes(node, '', findings);
    this.choiceOptions(node, '', findings);
    this.vocabularySystems(node, '', findings);
    this.inactiveTerms(node, '', findings);
    this.compositions(node, '', findings);
    this.identifiers(node, '', true, findings);
    this.versions(node, '', findings);
    if (kind === 'value-constraint') {
      if (typeof node['@id'] === 'string' && !this.constraintId(node['@id']))
        this.refuse(findings, '/@id', 'Expected a value-constraint identifier.');
    } else {
      this.bindingVersions(node, '', findings);
    }
  }

  /** Reuse the field policies for the same rules in standalone definitions. */
  private static definitionRules(source: ObjectNode, findings: ValidationFinding[]): void {
    const rules = source._valueConstraints;
    if (!object(rules)) return;
    if (rules.datatype === 'iri') {
      this.codedRules(rules, '/_valueConstraints', findings);
      return;
    }
    // A Boolean definition states its datatype alone.
    if (BooleanPolicy.isDatatype(rules.datatype)) {
      for (const key of Object.keys(rules))
        if (key !== 'datatype')
          this.refuse(findings, ValidationPolicy.child('/_valueConstraints', key), 'A Boolean definition states its datatype alone.');
      return;
    }
    if (temporalTypes.has(text(rules.datatype)) || DurationPolicy.isDatatype(rules.datatype)) {
      try {
        if (DurationPolicy.isDatatype(rules.datatype)) DurationPolicy.assertRules(rules);
        else if (Object.hasOwn(rules, 'granularity') || Object.hasOwn(rules, 'timezoneEnabled'))
          TemporalDefaultPolicy.assertRules(text(rules.datatype), text(rules.granularity), rules.timezoneEnabled);
      } catch (e) {
        this.refuse(findings, '/_valueConstraints', String(e));
      }
      return;
    }
    const textRule = rules.datatype === 'xsd:string';
    const projected: ObjectNode = { ...rules };
    if (!textRule) {
      projected.numberType = rules.datatype;
      if (Object.hasOwn(rules, 'decimalPlaces')) projected.decimalPlace = rules.decimalPlaces;
    }
    for (const finding of FieldValuePolicy.validateConfiguration({
      _ui: { inputType: textRule ? 'textfield' : 'numeric' },
      _valueConstraints: projected,
    })) {
      const path = finding.path.replace(/\/decimalPlace$/, '/decimalPlaces').replace(/\/numberType$/, '/datatype');
      findings.push({ ...finding, path });
    }
  }

  /** Branch depths and terminology releases in every coded entry, intersection operands included. */
  private static codedRules(rules: ObjectNode, path: string, findings: ValidationFinding[]): void {
    for (const list of ['values', 'exclude']) {
      const entries = rules[list];
      if (Array.isArray(entries)) entries.forEach((entry, i) => this.codedRule(entry, `${path}/${list}/${i}`, findings));
    }
  }

  private static codedRule(entry: unknown, path: string, findings: ValidationFinding[]): void {
    if (!object(entry)) return;
    if (typeof entry.termMaxDepth === 'number' && entry.termMaxDepth > 2147483647)
      this.refuse(findings, path + '/termMaxDepth', 'Branch depth must fit an integer.');
    if (object(entry.version) && typeof entry.version.id === 'string' && !entry.version.id.trim())
      this.refuse(findings, path + '/version/id', 'A terminology release needs a non-blank identifier.');
    if (Array.isArray(entry.of)) entry.of.forEach((operand, i) => this.codedRule(operand, `${path}/of/${i}`, findings));
    if (object(entry.resolved)) this.codedRules(entry.resolved, path + '/resolved', findings);
  }

  /**
   * Coded composition, which the meta-schemas describe only as alternatives. A standalone IRI
   * definition composes in `values` and `exclude`. A field carries them only as the projection of a
   * bound definition, with each reference's resolved snapshot. An operator outside the vocabulary, or
   * an intersection nested in another, is an unsupported operator rather than a silently narrower rule.
   */
  private static compositions(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    if (node !== declared) path += '/items';
    const rules = object(node._valueConstraints) ? node._valueConstraints : null;
    const at = path + '/_valueConstraints';
    if (rules !== null && node['@type'] === core + 'ValueConstraint') {
      if (rules.datatype !== 'iri' && Object.hasOwn(rules, 'exclude'))
        this.refuse(findings, at + '/exclude', 'Only an IRI value constraint can exclude terms.');
      this.composedEntries(rules, at, false, findings);
      if (rules.datatype === 'iri') this.repeatedEntries(rules, at, findings);
    } else if (rules !== null && node['@type'] === core + 'TemplateField') {
      this.repeatedEntries(rules, at, findings);
      const key = ['values', 'exclude'].find((name) => Object.hasOwn(rules, name));
      if (key !== undefined) {
        if (!object(node._valueConstraintRef))
          findings.push(
            ValidationPolicy.finding(
              'unsupportedOperator',
              at + '/' + key,
              'Composed coded rules are permitted only on a field bound to a value constraint.',
            ),
          );
        else this.composedEntries(rules, at, true, findings);
      }
    }
    for (const [key, child] of this.children(node)) this.compositions(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /**
   * Refuses an entry of a term list or an intersection's `of` list that differs from an earlier one
   * only by a stated default. The meta-schemas refuse an identical one. The lists under `resolved`
   * are held to the same rule.
   */
  private static repeatedEntries(rules: unknown, path: string, findings: ValidationFinding[]): void {
    if (!object(rules)) return;
    for (const list of termLists) {
      const entries = rules[list];
      if (!Array.isArray(entries)) continue;
      for (const i of CodedEntries.restatements(entries))
        this.refuse(findings, `${path}/${list}/${i}`, 'This entry repeats an earlier one.');
      entries.forEach((entry: unknown, i) => {
        if (!object(entry)) return;
        this.repeatedEntries(entry.resolved, `${path}/${list}/${i}/resolved`, findings);
        if (Array.isArray(entry.of)) {
          for (const j of CodedEntries.restatements(entry.of))
            this.refuse(findings, `${path}/${list}/${i}/of/${j}`, 'This entry repeats an earlier one.');
          entry.of.forEach((operand, j) => {
            if (object(operand)) this.repeatedEntries(operand.resolved, `${path}/${list}/${i}/of/${j}/resolved`, findings);
          });
        }
      });
    }
  }

  private static composedEntries(rules: ObjectNode, path: string, snapshot: boolean, findings: ValidationFinding[]): void {
    for (const list of ['values', 'exclude']) {
      const entries = rules[list];
      if (Array.isArray(entries))
        entries.forEach((entry, i) => this.composedEntry(entry, `${path}/${list}/${i}`, snapshot, false, findings));
    }
  }

  private static composedEntry(entry: unknown, path: string, snapshot: boolean, operand: boolean, findings: ValidationFinding[]): void {
    if (!object(entry)) return;
    const type = entry.type;
    const unsupported = (message: string): void => {
      findings.push(ValidationPolicy.finding('unsupportedOperator', path + '/type', message));
    };
    if (type === 'intersection') {
      if (operand) unsupported('An intersection operand cannot itself be an intersection.');
      else if (!Array.isArray(entry.of) || entry.of.length < 2)
        this.refuse(findings, path + '/of', 'An intersection requires at least two operands.');
      else entry.of.forEach((child, i) => this.composedEntry(child, `${path}/of/${i}`, snapshot, true, findings));
    } else if (type === 'reference') {
      if (typeof entry.id === 'string' && !this.constraintId(entry.id))
        this.refuse(findings, path + '/id', 'Expected a value-constraint identifier.');
      if (typeof entry.version !== 'string' || !SemVer.isValid(entry.version))
        this.refuse(findings, path + '/version', 'A reference pins an exact published version.');
      if (!snapshot && Object.hasOwn(entry, 'resolved'))
        this.refuse(findings, path + '/resolved', 'A standalone definition names a reference by its id and version alone.');
      if (snapshot && !object(entry.resolved))
        this.refuse(findings, path + '/resolved', 'A projected reference must carry its resolved snapshot.');
      if (snapshot && object(entry.resolved)) this.composedEntries(entry.resolved, path + '/resolved', true, findings);
    } else if (type === 'ontology' || type === 'class' || type === 'branch') {
      if (Object.hasOwn(entry, 'exclusions'))
        this.refuse(
          findings,
          path + '/exclusions',
          'A standalone value constraint removes terms with exclude, not with exclusions on an ontology entry.',
        );
    } else unsupported(`Unsupported coded value-constraint operator '${String(type)}'.`);
  }

  private static constraintId(id: string): boolean {
    return IdentifierPolicy.isValid(id) && /^https?:\/\/[^/?#]+(?:\/[^?#]*)?\/value-constraints\/[^/?#]+$/.test(id);
  }

  private static bindingVersions(declared: unknown, path: string, findings: ValidationFinding[]): boolean {
    const node = definition(declared);
    if (!node) return false;
    if (node !== declared) path += '/items';
    const ref = node._valueConstraintRef;
    let bound = object(ref);
    if (object(ref)) {
      if (typeof ref.id !== 'string' || !this.constraintId(ref.id))
        this.refuse(findings, path + '/_valueConstraintRef/id', 'Expected a value-constraint identifier.');
      if (typeof ref.version !== 'string' || !SemVer.isValid(ref.version))
        this.refuse(findings, path + '/_valueConstraintRef/version', 'Expected an exact published version.');
      const input = object(node._ui) ? node._ui.inputType : undefined;
      const props = object(node.properties) ? node.properties : {};
      const rules = object(node._valueConstraints) ? node._valueConstraints : {};
      const allowed = new Set(['requiredValue', 'recommendedValue', 'multipleChoice', 'defaultValue']);
      if (input === 'textfield' && Object.hasOwn(props, '@id') && !Object.hasOwn(props, '@value')) {
        const groups = ['classes', 'ontologies', 'branches'];
        groups.forEach((key) => allowed.add(key));
        allowed.add('valueSets').add('includeInactive').add('values').add('exclude');
        const grouped = groups.some((key) => Array.isArray(rules[key]) && rules[key].length);
        const composed = Array.isArray(rules.values) && rules.values.length > 0;
        if (!grouped && !composed) this.refuse(findings, path + '/_valueConstraints', 'A bound controlled-term field needs a coded rule.');
        // A composed projection states its rules in values alone, so the grouped arrays beside it are empty.
        if (grouped && (Object.hasOwn(rules, 'values') || Object.hasOwn(rules, 'exclude')))
          this.refuse(findings, path + '/_valueConstraints', 'A composed bound field states its rules in values alone.');
        if (Object.hasOwn(rules, 'exclude') && !Object.hasOwn(rules, 'values'))
          this.refuse(findings, path + '/_valueConstraints/exclude', 'A composed bound field needs values beside exclude.');
      } else if ((input === 'numeric' || input === 'textfield') && Object.hasOwn(props, '@value') && !Object.hasOwn(props, '@id')) {
        const keys =
          input === 'numeric'
            ? ['numberType', 'unitOfMeasure', 'minValue', 'maxValue', 'decimalPlace']
            : ['minLength', 'maxLength', 'regex'];
        keys.forEach((key) => allowed.add(key));
        if (input === 'numeric' && !Object.hasOwn(rules, 'numberType'))
          this.refuse(findings, path + '/_valueConstraints/numberType', 'A bound numeric field needs a datatype.');
      } else if (input === 'duration' && Object.hasOwn(props, '@value') && !Object.hasOwn(props, '@id')) {
        ['durationType', ...durationKeys].forEach((k) => allowed.add(k));
      } else if (input === 'boolean' && Object.hasOwn(props, '@value') && !Object.hasOwn(props, '@id')) {
        allowed.add('booleanType');
        if (!BooleanPolicy.isDatatype(rules.booleanType))
          this.refuse(findings, path + '/_valueConstraints/booleanType', 'A bound Boolean field needs its projected datatype.');
      } else if (input === 'temporal' && Object.hasOwn(props, '@value') && !Object.hasOwn(props, '@id')) {
        allowed.add('temporalType').add('temporalGranularity').add('timezoneEnabled');
        if (!temporalTypes.has(text(rules.temporalType)))
          this.refuse(findings, path + '/_valueConstraints/temporalType', 'A bound temporal field needs its exact projected datatype.');
      } else this.refuse(findings, path + '/_valueConstraintRef', 'This field cannot bind to a value constraint.');
      for (const key of Object.keys(rules))
        if (!allowed.has(key)) this.refuse(findings, ValidationPolicy.child(path + '/_valueConstraints', key), 'Incompatible bound rule.');
    }
    for (const [name, child] of this.children(node)) {
      if (this.bindingVersions(child, ValidationPolicy.child(path + '/properties', name), findings)) bound = true;
    }
    const expected = bound ? SchemaVersionValues.EXTENDED : SchemaVersionValues.CURRENT;
    if (node['schema:schemaVersion'] !== expected)
      this.refuse(findings, path + '/schema:schemaVersion', 'Expected model version ' + expected + '.');
    return bound;
  }

  /** A template's or element's children: each property whose definition has a `_ui`, with that definition. */
  private static children(container: ObjectNode): [string, unknown, ObjectNode][] {
    if (!object(container.properties)) return [];
    const result: [string, unknown, ObjectNode][] = [];
    const props = container.properties;
    for (const key of Object.keys(props)) {
      const declared = props[key];
      const child = definition(declared);
      if (child !== null && object(child._ui)) result.push([key, declared, child]);
    }
    return result;
  }

  private static refuse(findings: ValidationFinding[], path: string, message: string): void {
    findings.push(ValidationPolicy.finding('valueShape', path, message));
  }

  private static readonly nonSerializing = new Set(['page-break', 'section-break', 'richtext', 'image', 'youtube', 'attribute-value']);
  private static readonly noInstanceTypeInputs = new Set([
    'numeric',
    'temporal',
    'duration',
    'boolean',
    'page-break',
    'section-break',
    'richtext',
    'image',
    'youtube',
    'attribute-value',
  ]);
  private static readonly rootContext = new Set([
    'rdfs',
    'xsd',
    'pav',
    'schema',
    'oslc',
    'skos',
    '@language',
    'schema:isBasedOn',
    'schema:name',
    'schema:description',
    'rdfs:label',
    'skos:notation',
    'pav:createdOn',
    'pav:createdBy',
    'pav:lastUpdatedOn',
    'oslc:modifiedBy',
    'pav:derivedFrom',
  ]);

  private static childKeys(container: ObjectNode, root: boolean, path: string, findings: ValidationFinding[]): void {
    const children = this.children(container);
    const keys = new Set(children.map(([name]) => name));
    const ordinary = new Set(
      children.filter(([, , child]) => !this.nonSerializing.has(text((child._ui as ObjectNode).inputType))).map(([name]) => name),
    );
    const dynamic = children.some(([, , child]) => (child._ui as ObjectNode).inputType === 'attribute-value');
    const ui = object(container._ui) ? container._ui : {};
    const matches = (names: unknown[], expected: Set<string>) =>
      names.length === expected.size &&
      new Set(names).size === expected.size &&
      names.every((name) => typeof name === 'string' && expected.has(name));
    if (!Array.isArray(ui.order) || !matches(ui.order, keys))
      this.refuse(findings, path + '/_ui/order', 'Display order must list every child exactly once.');
    for (const map of ['propertyLabels', 'propertyDescriptions']) {
      const labels = ui[map];
      if (object(labels))
        for (const key of Object.keys(labels))
          if (!keys.has(key)) this.refuse(findings, ValidationPolicy.child(path + '/_ui/' + map, key), 'Unknown child.');
    }
    if (Array.isArray(container.required) && !matches(container.required.slice(root ? 9 : 2), ordinary))
      this.refuse(findings, path + '/required', 'Required children must be exactly the data fields and elements.');
    const properties = object(container.properties) ? container.properties : {};
    const context = object(properties['@context']) ? properties['@context'] : {};
    for (const node of [container, context])
      if (dynamic ? !object(node.additionalProperties) : node.additionalProperties !== false)
        this.refuse(
          findings,
          path + (node === container ? '' : '/properties/@context') + '/additionalProperties',
          'Only a direct attribute-value parent admits dynamic properties.',
        );
    const mappings = object(context.properties) ? context.properties : {};
    for (const key of Object.keys(mappings)) {
      const location = ValidationPolicy.child(path + '/properties/@context/properties', key);
      const prefix = JsonTemplateInstanceContent.CONTEXT_VERBATIM[key];
      const mapping = mappings[key];
      if (!root && typeof prefix === 'string' && (!object(mapping) || !Array.isArray(mapping.enum) || mapping.enum[0] !== prefix))
        this.refuse(findings, location, 'Cannot rebind a standard namespace.');
      else if (!keys.has(key) && key !== '_annotations' && !(root && this.rootContext.has(key)))
        this.refuse(findings, location, 'Mapping names no child.');
    }
    if (Array.isArray(context.required))
      for (const key of context.required)
        if (typeof key === 'string' && !Object.hasOwn(mappings, key))
          this.refuse(findings, path + '/properties/@context/required', 'Required context key has no declaration.');
    const type = properties['@type'];
    if (object(type) && Array.isArray(type.oneOf)) {
      const [single, list] = type.oneOf;
      if (JSON.stringify(single?.enum) !== JSON.stringify(list?.items?.enum))
        this.refuse(findings, path + '/properties/@type', 'Both forms of @type must allow the same types.');
      if (Array.isArray(single?.enum))
        for (const cls of single.enum as unknown[])
          if (typeof cls === 'string' && !StandaloneIriPolicy.isStandalone(cls))
            this.refuse(findings, path + '/properties/@type/oneOf/0/enum', `An instance's class ${StandaloneIriPolicy.requirement(cls)}.`);
    }
    for (const [key, , child] of children) {
      const location = ValidationPolicy.child(path + '/properties', key);
      if (TextPolicy.isBlank(key)) this.refuse(findings, location, 'A child key must not be blank.');
      else if (ReservedNames.isReservedName(key)) this.refuse(findings, location, `Child key "${key}" is reserved for instance metadata.`);
      if (child['@type'] === core + 'TemplateElement') this.childKeys(child, false, location, findings);
    }
  }

  /**
   * A checkbox, an attribute-value field and a multiple-choice list hold a list of answers, so a template
   * or element declares each as an array. A standalone field is the reusable definition and stays an object.
   */
  private static inherentlyMultiple(container: ObjectNode, path: string, findings: ValidationFinding[]): void {
    for (const [name, declared, child] of this.children(container)) {
      const location = ValidationPolicy.child(path + '/properties', name);
      const input = text((child._ui as ObjectNode).inputType);
      const multipleChoice = object(child._valueConstraints) && child._valueConstraints.multipleChoice === true;
      const multiple = input === 'checkbox' || input === 'attribute-value' || (input === 'list' && multipleChoice);
      if (multiple && !(object(declared) && declared.type === 'array'))
        this.refuse(findings, location + '/type', 'Checkbox, attribute-value and multiple-choice list fields must be declared as arrays.');
      if (declared !== child) this.attributeValueMinimum(declared, child, location, findings);
      this.inherentlyMultiple(child, location, findings);
    }
  }

  /**
   * An attribute-value field's list has no minimum but 0. Whoever fills in an instance names its
   * attributes, so neither a parent nor a standalone field can require some.
   */
  private static attributeValueMinimum(list: unknown, field: ObjectNode, path: string, findings: ValidationFinding[]): void {
    if (!object(list) || !object(field._ui) || field._ui.inputType !== 'attribute-value') return;
    if (typeof list.minItems === 'number' && list.minItems >= 1)
      this.refuse(findings, path + '/minItems', "An attribute-value field's minItems must be 0.");
  }

  private static propertyIris(container: ObjectNode, path: string, findings: ValidationFinding[]): void {
    const context = object(container.properties) ? container.properties['@context'] : undefined;
    const mappings = object(context) && object(context.properties) ? context.properties : {};
    for (const [key, , child] of this.children(container)) {
      const inputType = object(child._ui) ? text(child._ui.inputType) : '';
      const requiresPropertyIri = !this.nonSerializing.has(inputType) && child['@type'] !== core + 'StaticTemplateField';
      const mapping = mappings[key];
      const iris = object(mapping) && Array.isArray(mapping.enum) ? mapping.enum : [];
      if (iris.length > 0) {
        for (const iri of iris)
          if (typeof iri === 'string' && !StandaloneIriPolicy.isStandalone(iri))
            this.refuse(
              findings,
              ValidationPolicy.child(path + '/properties/@context/properties', key) + '/enum',
              `The property IRI of child "${key}" ${StandaloneIriPolicy.requirement(iri)}.`,
            );
      } else if (requiresPropertyIri) {
        this.refuse(
          findings,
          ValidationPolicy.child(path + '/properties/@context/properties', key),
          `Child "${key}" requires a property IRI.`,
        );
      }
      this.propertyIris(child, ValidationPolicy.child(path + '/properties', key), findings);
    }
  }

  private static derivedFrom(node: unknown, segments: (string | number)[], findings: ValidationFinding[]): void {
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const item = node[i];
        if (item !== null && typeof item === 'object') {
          segments.push(i);
          this.derivedFrom(item, segments, findings);
          segments.pop();
        }
      }
      return;
    }
    if (!object(node)) return;
    const value = node['pav:derivedFrom'];
    if (typeof value === 'string' && !StandaloneIriPolicy.isStandalone(value)) {
      this.refuse(
        findings,
        ValidationPolicy.pointer(segments) + '/pav:derivedFrom',
        `pav:derivedFrom ${StandaloneIriPolicy.requirement(value)}.`,
      );
    }
    for (const key of Object.keys(node)) {
      const item = node[key];
      if (item !== null && typeof item === 'object') {
        segments.push(key);
        this.derivedFrom(item, segments, findings);
        segments.pop();
      }
    }
  }

  /**
   * The annotations of every node that carries them, at any depth, as Java's `CedarValidator` judges
   * them in `collectAnnotationErrors`. Each key is the absolute IRI of the property it states, and a
   * node with annotations nests them with `"_annotations": "@nest"` in its own `@context`, without which
   * a JSON-LD processor drops them. A `properties` object holds JSON Schema declarations, so its
   * `_annotations` declares the annotations of an instance and carries none.
   */
  private static annotations(node: unknown, path: string, declarations: boolean, findings: ValidationFinding[]): void {
    if (Array.isArray(node)) {
      node.forEach((item, index) => this.annotations(item, ValidationPolicy.child(path, index), false, findings));
      return;
    }
    if (!object(node)) return;
    const annotations = declarations ? undefined : node._annotations;
    if (annotations !== undefined) {
      for (const [segments, message] of Annotations.jsonErrors(annotations))
        this.refuse(findings, path + '/_annotations' + ValidationPolicy.pointer(segments), message);
      const context = node['@context'];
      if (object(annotations) && Object.keys(annotations).length > 0 && (!object(context) || context._annotations !== '@nest'))
        this.refuse(findings, path + '/@context/_annotations', '@context must map _annotations to @nest when _annotations is present.');
    }
    for (const [key, child] of Object.entries(node)) {
      if (key === '_annotations' || key === '@context') continue;
      this.annotations(child, ValidationPolicy.child(path, key), !declarations && key === 'properties', findings);
    }
  }

  /** A stated default of a field whose value is an IRI must be a standalone absolute IRI. */
  private static iriDefaults(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    const value = object(node._valueConstraints) ? node._valueConstraints.defaultValue : undefined;
    if (iriInputs.has(text(object(node._ui) ? node._ui.inputType : undefined)) && typeof value === 'string' && value !== '')
      if (!StandaloneIriPolicy.isStandalone(value))
        this.refuse(
          findings,
          path + '/_valueConstraints/defaultValue',
          `A link field's default value ${StandaloneIriPolicy.requirement(value)}.`,
        );
    for (const [key, child] of this.children(node)) this.iriDefaults(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /**
   * Field-level answer `@type` restrictions (`properties.@type.oneOf`). Numeric, temporal, duration,
   * Boolean, attribute-value and static fields cannot state one; eligible fields must give matching,
   * unique standalone absolute IRIs in both arms.
   */
  private static fieldInstanceTypes(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    const input = object(node._ui) ? text(node._ui.inputType) : '';
    if (input !== '') {
      const properties = object(node.properties) ? node.properties : {};
      const typeNode = object(properties['@type']) ? properties['@type'] : null;
      const arms = typeNode && Array.isArray(typeNode.oneOf) ? typeNode.oneOf : null;
      const singleEnum = arms && object(arms[0]) ? arms[0].enum : undefined;
      const arrayEnum = arms && object(arms[1]) && object(arms[1].items) ? arms[1].items.enum : undefined;
      if (singleEnum !== undefined || arrayEnum !== undefined) {
        if (this.noInstanceTypeInputs.has(input)) {
          this.refuse(findings, path + '/properties/@type', 'This field type cannot restrict answer @type.');
        } else {
          if (JSON.stringify(singleEnum) !== JSON.stringify(arrayEnum)) {
            this.refuse(findings, path + '/properties/@type', 'Both forms of @type must allow the same types.');
          }
          if (Array.isArray(singleEnum)) {
            const seen = new Set<string>();
            for (const cls of singleEnum as unknown[]) {
              if (typeof cls === 'string' && !StandaloneIriPolicy.isStandalone(cls)) {
                this.refuse(
                  findings,
                  path + '/properties/@type/oneOf/0/enum',
                  `An answer's class ${StandaloneIriPolicy.requirement(cls)}.`,
                );
              } else if (typeof cls === 'string' && seen.has(cls)) {
                this.refuse(findings, path + '/properties/@type/oneOf/0/enum', `An answer's class ${cls} is listed more than once.`);
              } else if (typeof cls === 'string') {
                seen.add(cls);
              }
            }
          }
        }
      }
    }
    for (const [key, child] of this.children(node))
      this.fieldInstanceTypes(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /**
   * Each label of a choice field identifies one option, so no two are the same. A radio field and a single-choice
   * list hold one answer, so at most one option is a default, and a `defaultValue` beside it is the same option. A
   * list that does not state `multipleChoice` is multiple-choice when its parent declares it as an array. The
   * meta-schemas refuse two identical options with `uniqueItems`, which cannot compare labels alone or count defaults.
   * The YAML readers hold a field to the same rules.
   */
  private static choiceOptions(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    if (node !== declared) path += '/items';
    const input = text(object(node._ui) ? node._ui.inputType : undefined);
    const rules = object(node._valueConstraints) ? node._valueConstraints : {};
    if (choiceInputs.has(input) && Array.isArray(rules.literals)) {
      const multiple = Object.hasOwn(rules, 'multipleChoice') ? rules.multipleChoice === true : node !== declared;
      const single = input === 'radio' || (input === 'list' && !multiple);
      const labels = new Set<string>();
      let selected = false;
      rules.literals.forEach((option: unknown, i) => {
        if (!object(option)) return;
        const at = `${path}/_valueConstraints/literals/${i}`;
        if (typeof option.label === 'string') {
          if (labels.has(option.label)) this.refuse(findings, at + '/label', 'Option labels must be unique.');
          labels.add(option.label);
        }
        if (!single || option.selectedByDefault !== true) return;
        if (selected) this.refuse(findings, at + '/selectedByDefault', 'A single-choice field can select only one option.');
        else if (ChoiceDefaultValueValidator.conflicts(rules.defaultValue, option.label))
          this.refuse(findings, path + '/_valueConstraints/defaultValue', ChoiceDefaultValueValidator.CONFLICT);
        selected = true;
      });
    }
    for (const [key, child] of this.children(node)) this.choiceOptions(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /** The meta-schemas ask only for a nonempty string where an entry states its vocabulary's system. */
  private static vocabularySystems(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    if (node !== declared) path += '/items';
    for (const at of VocabularySystem.malformed(node._valueConstraints))
      this.refuse(findings, path + '/_valueConstraints' + at, VocabularySystem.MESSAGE);
    for (const [key, child] of this.children(node))
      this.vocabularySystems(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /**
   * Only a field whose value is a term selects terms, so only such a field can admit inactive ones.
   * The literal-field meta-schema describes controlled-term and text fields alike, so it cannot refuse
   * `includeInactive` on a text field by itself.
   */
  private static inactiveTerms(declared: unknown, path: string, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    const rules = object(node._valueConstraints) ? node._valueConstraints : {};
    if (node['@type'] === core + 'TemplateField' && Object.hasOwn(rules, 'includeInactive')) {
      const props = object(node.properties) ? node.properties : {};
      if (!Object.hasOwn(props, '@id') || Object.hasOwn(props, '@value'))
        this.refuse(
          findings,
          path + '/_valueConstraints/includeInactive',
          'includeInactive applies only to a field whose value is a term.',
        );
    }
    for (const [key, child] of this.children(node)) this.inactiveTerms(child, ValidationPolicy.child(path + '/properties', key), findings);
  }

  /**
   * Every identifier a schema artifact states outside its children's values must be a standalone
   * absolute IRI written in full: root and embedded `@id`, provenance user IRIs, previous versions,
   * static image URLs, vocabulary/term/exclusion/reference IRIs, and default term URIs.
   */
  private static identifiers(declared: unknown, path: string, _root: boolean, findings: ValidationFinding[]): void {
    const node = definition(declared);
    if (node === null) return;
    const requireStandalone = (value: unknown, location: string, what: string): void => {
      if (typeof value === 'string' && !StandaloneIriPolicy.isStandalone(value))
        this.refuse(findings, location, `${what} ${StandaloneIriPolicy.requirement(value)}.`);
    };
    requireStandalone(node['@id'], path + '/@id', '@id');
    requireStandalone(node['pav:previousVersion'], path + '/pav:previousVersion', 'pav:previousVersion');
    requireStandalone(node['pav:createdBy'], path + '/pav:createdBy', 'pav:createdBy');
    requireStandalone(node['oslc:modifiedBy'], path + '/oslc:modifiedBy', 'oslc:modifiedBy');
    if (object(node._ui) && node._ui.inputType === 'image' && typeof node._ui._content === 'string' && node._ui._content !== '') {
      requireStandalone(node._ui._content, path + '/_ui/_content', 'A static image URL');
    }
    const constraints = object(node._valueConstraints) ? node._valueConstraints : {};
    // Coded entries in the standalone rule keys: a definition's, or a bound field's composed projection,
    // with intersection operands and resolved snapshots at any depth.
    const codedEntry = (entry: unknown, base: string): void => {
      if (!object(entry)) return;
      for (const key of ['sourceIri', 'sourceUri']) requireStandalone(entry[key], base + '/' + key, key);
      for (const key of ['termIri', 'termBaseIri']) requireStandalone(entry[key], base + '/' + key, key);
      if (object(entry.links))
        for (const key of ['landingPage', 'icon']) requireStandalone(entry.links[key], base + '/links/' + key, 'links.' + key);
      if (Array.isArray(entry.exclusions))
        entry.exclusions.forEach((iri, j) => requireStandalone(iri, base + '/exclusions/' + j, 'An excluded term'));
      if (entry.type === 'reference') requireStandalone(entry.id, base + '/id', "A reference's id");
      if (Array.isArray(entry.of)) entry.of.forEach((operand, j) => codedEntry(operand, base + '/of/' + j));
      if (object(entry.resolved)) codedLists(entry.resolved, base + '/resolved');
    };
    const codedLists = (rules: ObjectNode, base: string): void => {
      for (const list of ['values', 'exclude']) {
        const entries = rules[list];
        if (Array.isArray(entries)) entries.forEach((entry, i) => codedEntry(entry, `${base}/${list}/${i}`));
      }
    };
    if (node['@type'] === core + 'ValueConstraint' || node['@type'] === core + 'TemplateField')
      codedLists(constraints, path + '/_valueConstraints');
    const reserved = constraints.valueSets;
    if (reserved !== undefined && (!Array.isArray(reserved) || reserved.length !== 0)) {
      this.refuse(findings, path + '/_valueConstraints/valueSets', 'Expected an empty array.');
    }
    for (const group of ['ontologies', 'classes', 'branches']) {
      const entries = constraints[group];
      if (Array.isArray(entries))
        entries.forEach((entry, index) => {
          if (!object(entry)) return;
          const entryPath = `${path}/_valueConstraints/${group}/${index}`;
          requireStandalone(entry.uri, `${entryPath}/uri`, `A ${group} constraint's uri`);
          requireStandalone(entry.iri, `${entryPath}/iri`, `A ${group} constraint's iri`);
          if (Array.isArray(entry.exclusions))
            entry.exclusions.forEach((iri, j) => requireStandalone(iri, `${entryPath}/exclusions/${j}`, 'An excluded term'));
        });
    }
    if (object(constraints.defaultValue))
      requireStandalone(constraints.defaultValue.termUri, path + '/_valueConstraints/defaultValue/termUri', "A default value's termUri");
    for (const [key, child] of this.children(node))
      this.identifiers(child, ValidationPolicy.child(path + '/properties', key), false, findings);
  }

  /**
   * A version of three numbers, each of which fits an int, other than `0.0.0`, as the readers and the
   * server's `ResourceVersion` hold it. The meta-schemas' pattern refuses every other shape.
   */
  private static versions(node: unknown, path: string, findings: ValidationFinding[]): void {
    if (Array.isArray(node)) node.forEach((item, index) => this.versions(item, ValidationPolicy.child(path, index), findings));
    if (!object(node)) return;
    const version = node['pav:version'];
    if (typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version)) {
      const fits = version.split('.').every((part) => part.length < 10 || (part.length === 10 && part <= '2147483647'));
      if (!fits) this.refuse(findings, path + '/pav:version', 'Each part of pav:version must fit an int.');
      else if (version === '0.0.0') this.refuse(findings, path + '/pav:version', 'pav:version must not be 0.0.0.');
    }
    for (const [key, item] of Object.entries(node)) this.versions(item, ValidationPolicy.child(path, key), findings);
  }
}
