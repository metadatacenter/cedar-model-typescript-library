import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ControlledTermField } from './ControlledTermField';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { JsonSchema } from '../../../constants/JsonSchema';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import { BioportalTermType } from '../../../types/bioportal-types/BioportalTermType';
import { ControlledTermFieldImpl } from './ControlledTermFieldImpl';
import { ControlledTermVersion } from './value-constraint/ControlledTermVersion';
import { ConstraintLinks, readConstraintLinks } from './value-constraint/ConstraintLinks';
import { Iri } from '../../../types/wrapped-types/Iri';
import { JavaStrings } from '../../../util/JavaStrings';
import { JsonTermConstraintChecks } from '../../../../../io/reader/json/JsonTermConstraintChecks';
import { ExactDecimal } from '../../../../../policy/NumericPolicy';
import { readBranchOperator } from './value-constraint/branch/BranchOperator';
import { readIncludeInactive } from './value-constraint/IncludeInactive';
import { ValueConstraintCodedEntryCodec } from '../../../value-constraint/ValueConstraintCodedEntryCodec';

export class JsonFieldReaderControlledTerm extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): ControlledTermField {
    const field = ControlledTermFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);

    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      const at = path.add(CedarModel.valueConstraints);
      // The reads below take each constraint to be an object, so one that is not is refused first.
      JsonTermConstraintChecks.assertEntriesAreObjects(fieldSourceObject, path);
      mutable(field.valueConstraints).ontologies = this.getOntologies(
        ReaderUtil.getNodeList(valueConstraints, CedarModel.ontologies),
        at.add(CedarModel.ontologies),
      );
      mutable(field.valueConstraints).classes = this.getClasses(ReaderUtil.getNodeList(valueConstraints, CedarModel.classes));
      mutable(field.valueConstraints).branches = this.getBranches(
        ReaderUtil.getNodeList(valueConstraints, CedarModel.branches),
        at.add(CedarModel.branches),
      );
      mutable(field.valueConstraints).valueSets = this.getValueSets(
        ReaderUtil.getNodeList(valueConstraints, CedarModel.valueSets),
        at.add(CedarModel.valueSets),
      );
      // The reads above refuse some malformed constraints, each with the message it always gave. Java
      // refuses more, such as an ontology with no acronym, and these checks refuse the rest.
      JsonTermConstraintChecks.assertReadable(fieldSourceObject, path);
      mutable(field.valueConstraints).defaultValue = this.getDefaultValue(
        ReaderUtil.getNodeOrNull(valueConstraints, CedarModel.defaultValue),
      );
      mutable(field.valueConstraints).includeInactive = readIncludeInactive(
        JsonFieldReaderControlledTerm.own(valueConstraints, CedarModel.ValueConstraints.includeInactive),
        at.add(CedarModel.ValueConstraints.includeInactive).toPointer(),
      );
      mutable(field.valueConstraints).actions = this.getActions(
        ReaderUtil.getNodeList(valueConstraints, CedarModel.actions),
        at.add(CedarModel.actions),
      );
      this.readComposedRules(field, valueConstraints, at);
    }
    return field;
  }

  /**
   * The composed projection of a bound definition: `values`, and an optional `exclude`, each entry
   * spelled with the standalone rule keys and each reference carrying its resolved snapshot. The
   * generic field reader has already refused them on an unbound field. A composed field states its
   * rules there alone, so a grouped array or action that is not empty beside them is refused.
   */
  private readComposedRules(field: ControlledTermField, valueConstraints: JsonNode, at: JsonPath): void {
    const hasValues = Object.hasOwn(valueConstraints, CedarModel.values);
    const hasExclude = Object.hasOwn(valueConstraints, CedarModel.exclude);
    if (!hasValues && !hasExclude) {
      return;
    }
    if (!hasValues) {
      throw new Error(`A composed field's "exclude" requires its "values" at ${at.add(CedarModel.values).toPointer()}.`);
    }
    for (const group of [CedarModel.ontologies, CedarModel.classes, CedarModel.branches, CedarModel.valueSets, CedarModel.actions]) {
      const stated: unknown = JsonFieldReaderControlledTerm.own(valueConstraints, group);
      if (Array.isArray(stated) && stated.length > 0) {
        throw new Error(`A composed field states its rules in "values" alone, not also in "${group}", at ${at.add(group).toPointer()}.`);
      }
    }
    mutable(field.valueConstraints).values = ValueConstraintCodedEntryCodec.readEntries(
      valueConstraints[CedarModel.values],
      at.add(CedarModel.values),
      'json',
      'snapshot',
    );
    mutable(field.valueConstraints).exclude = hasExclude
      ? ValueConstraintCodedEntryCodec.readExclude(valueConstraints[CedarModel.exclude], at.add(CedarModel.exclude), 'json', 'snapshot')
      : [];
  }

  private getOntologies(nodeList: Array<JsonNode>, path: JsonPath): Array<ControlledTermOntology> {
    const ret: Array<ControlledTermOntology> = [];
    nodeList.forEach((o, index) => {
      const ontology = ModelDrafts.create(
        () =>
          new ControlledTermOntology(
            ReaderUtil.getStringOrEmpty(o, CedarModel.ValueConstraints.acronym),
            ReaderUtil.getStringOrEmpty(o, CedarModel.ValueConstraints.name),
            ReaderUtil.getJsonJavaIntOrNull(o, CedarModel.ValueConstraints.numTerms, path.add(index)),
            JsonFieldReaderControlledTerm.readOntologyUri(o),
            ...JsonFieldReaderControlledTerm.readSourceAndVersion(o),
            JsonFieldReaderControlledTerm.readExclusions(o, path.add(index)),
          ),
      );
      ret.push(ontology);
    });
    return ret;
  }

  private getClasses(nodeList: Array<JsonNode>): Array<ControlledTermClass> {
    const ret: Array<ControlledTermClass> = [];
    nodeList.forEach((c) => {
      const clazz = ModelDrafts.create(
        () =>
          new ControlledTermClass(
            ReaderUtil.getStringOrEmpty(c, CedarModel.ValueConstraints.label),
            ReaderUtil.getStringOrEmpty(c, CedarModel.ValueConstraints.source),
            BioportalTermType.forJsonType(JsonFieldReaderControlledTerm.own(c, CedarModel.ValueConstraints.type), 'A class constraint'),
            ReaderUtil.getStringOrEmpty(c, CedarModel.ValueConstraints.prefLabel),
            ReaderUtil.getIdentifierURI(c, CedarModel.ValueConstraints.uri),
            ...JsonFieldReaderControlledTerm.readSourceAndVersion(c),
          ),
      );
      ret.push(clazz);
    });
    return ret;
  }

  private getBranches(nodeList: Array<JsonNode>, path: JsonPath): Array<ControlledTermBranch> {
    const ret: Array<ControlledTermBranch> = [];
    nodeList.forEach((b, index) => {
      const branch = ModelDrafts.create(
        () =>
          new ControlledTermBranch(
            ReaderUtil.getStringOrEmpty(b, CedarModel.ValueConstraints.source),
            ReaderUtil.getStringOrEmpty(b, CedarModel.ValueConstraints.acronym),
            ReaderUtil.getStringOrEmpty(b, CedarModel.ValueConstraints.name),
            // Java requires a branch to state its depth as an integer, so an absent or null one is refused.
            ReaderUtil.getRequiredJsonJavaInt(b, CedarModel.ValueConstraints.maxDepth, path.add(index)),
            ReaderUtil.getIdentifierURI(b, CedarModel.ValueConstraints.uri),
            ...JsonFieldReaderControlledTerm.readSourceAndVersion(b),
            readBranchOperator(
              JsonFieldReaderControlledTerm.own(b, CedarModel.ValueConstraints.operator),
              path.add(index, CedarModel.ValueConstraints.operator).toPointer(),
            ),
          ),
      );
      ret.push(branch);
    });
    return ret;
  }

  private getValueSets(nodeList: Array<JsonNode>, path: JsonPath): Array<ControlledTermValueSet> {
    const ret: Array<ControlledTermValueSet> = [];
    nodeList.forEach((vs, index) => {
      const valueSet = ModelDrafts.create(
        () =>
          new ControlledTermValueSet(
            ReaderUtil.getStringOrEmpty(vs, CedarModel.ValueConstraints.vsCollection),
            ReaderUtil.getStringOrEmpty(vs, CedarModel.ValueConstraints.name),
            ReaderUtil.getJsonJavaIntOrNull(vs, CedarModel.ValueConstraints.numTerms, path.add(index)),
            ReaderUtil.getIdentifierURI(vs, CedarModel.ValueConstraints.uri),
            ...JsonFieldReaderControlledTerm.readSourceAndVersion(vs),
            JsonFieldReaderControlledTerm.readExclusions(vs, path.add(index)),
          ),
      );
      ret.push(valueSet);
    });
    return ret;
  }

  private getActions(nodeList: Array<JsonNode>, path: JsonPath): Array<ControlledTermAction> {
    const ret: Array<ControlledTermAction> = [];
    nodeList.forEach((vs, index) => {
      const action = ModelDrafts.create(
        () =>
          new ControlledTermAction(
            // Java holds an action's position as an optional `int`, so a fraction or a number past its range is refused.
            ReaderUtil.getJsonJavaIntOrNull(vs, CedarModel.ValueConstraints.to, path.add(index)),
            ControlledTermAction.forAction(JsonFieldReaderControlledTerm.own(vs, CedarModel.ValueConstraints.action)),
            ReaderUtil.getIdentifierURI(vs, CedarModel.ValueConstraints.termUri),
            // Not an identifier: the legacy editor writes "template" here for one of the template's own classes.
            ReaderUtil.getURI(vs, CedarModel.ValueConstraints.sourceUri),
            ReaderUtil.getStringOrEmpty(vs, CedarModel.ValueConstraints.source),
            BioportalTermType.forJsonType(
              JsonFieldReaderControlledTerm.own(vs, CedarModel.ValueConstraints.type),
              'A controlled-term action',
            ),
          ),
      );
      ret.push(action);
    });
    return ret;
  }

  /** The value at `key`, or undefined where the node states none. */
  private static own(node: JsonNode, key: string): unknown {
    return Object.hasOwn(node, key) ? node[key] : undefined;
  }

  /** Per-source exclusion list on an ontology or value-set entry, preserving exact order. */
  private static readExclusions(node: JsonNode, entryPath: JsonPath): string[] {
    const raw = JsonFieldReaderControlledTerm.own(node, CedarModel.ValueConstraints.exclusions);
    if (raw === undefined || raw === null) {
      return [];
    }
    if (!Array.isArray(raw)) {
      throw new Error(`Expected a list of strings at ${entryPath.add(CedarModel.ValueConstraints.exclusions).toPointer()}.`);
    }
    return raw.map((item: unknown, index: number) => {
      if (typeof item !== 'string' || item === '') {
        throw new Error(`Expected a non-empty string at ${entryPath.add(CedarModel.ValueConstraints.exclusions, index).toPointer()}.`);
      }
      return item;
    });
  }

  /**
   * An ontology's service address, or null where the constraint states none or states null, as Java's
   * `readAbsoluteUri` reads it. A stated address must be an absolute IRI. None is derived from the acronym.
   */
  private static readOntologyUri(node: JsonNode): Iri | null {
    const stated = JsonFieldReaderControlledTerm.own(node, CedarModel.ValueConstraints.uri);
    return stated === null || stated === undefined ? null : ReaderUtil.getIdentifierURI(node, CedarModel.ValueConstraints.uri);
  }

  /**
   * The optional source-explicit, version, and links fields (`iri`, `sourceSystem`, `version`,
   * `links`), in the order every constraint constructor takes them.
   */
  private static readSourceAndVersion(node: JsonNode): [Iri | null, string | null, ControlledTermVersion | null, ConstraintLinks | null] {
    // Java reads a stated null as no IRI, as it reads the empty string. Read as an IRI, null reached
    // the model and the writer wrote it back.
    const stated = JsonFieldReaderControlledTerm.own(node, CedarModel.ValueConstraints.iri);
    const iri = stated === null ? Iri.empty() : ReaderUtil.getURI(node, CedarModel.ValueConstraints.iri);
    const version = JsonFieldReaderControlledTerm.readVersion(ReaderUtil.getNodeOrNull(node, CedarModel.ValueConstraints.version));
    return [
      iri.isEmpty() ? null : iri,
      ReaderUtil.getString(node, CedarModel.ValueConstraints.sourceSystem),
      version,
      readConstraintLinks(node.links),
    ];
  }

  /**
   * The snapshot a constraint is pinned to, or null for the newest one. A version that is not an
   * object means the newest, as an absent one does, and the Java library reads it the same way. The
   * meta-schema admits it as a string, and the documented one is "latest". An object pins a
   * snapshot, so it must name one, and a missing, empty or blank `id` is refused, as Java and the
   * meta-schema refuse it. Blank is Java's `String.isBlank`.
   */
  private static readVersion(versionNode: JsonNode | null): ControlledTermVersion | null {
    if (versionNode === null || typeof versionNode !== 'object' || Array.isArray(versionNode)) {
      return null;
    }
    const id: unknown = ReaderUtil.getNodeOrNull(versionNode, CedarModel.ValueConstraints.versionId);
    if (typeof id !== 'string' || id === '') {
      throw new Error(
        `A pinned version needs a non-empty string at "${CedarModel.ValueConstraints.version}.${CedarModel.ValueConstraints.versionId}".`,
      );
    }
    if (JavaStrings.isBlank(id)) {
      throw new Error(
        `A pinned version's id at "${CedarModel.ValueConstraints.version}.${CedarModel.ValueConstraints.versionId}" must not be blank.`,
      );
    }
    return ModelDrafts.create(
      () =>
        new ControlledTermVersion(
          id,
          ReaderUtil.getString(versionNode, CedarModel.ValueConstraints.versionEffectiveDate),
          ReaderUtil.getString(versionNode, CedarModel.ValueConstraints.versionDeclaredVersion),
        ),
    );
  }

  private static isObject(value: unknown): value is JsonNode {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  /**
   * The default a controlled-term field states, read as Java's reader reads it. A string or a number
   * names no term, and states no default for this kind of field. An object names a term: its termUri
   * is an identifier, and its rdfs:label is a string that is not empty. Any other value is refused.
   */
  private getDefaultValue(node: unknown): ControlledTermDefaultValue | null {
    if (node === null || node === undefined || typeof node === 'string' || typeof node === 'number' || ExactDecimal.isExact(node)) {
      return null;
    }
    if (!JsonFieldReaderControlledTerm.isObject(node)) {
      throw new Error(`A controlled-term default must be an object stating ${JsonSchema.termUri} and ${JsonSchema.rdfsLabel}.`);
    }
    const termUri = ReaderUtil.getIdentifierURI(node, JsonSchema.termUri);
    const rdfsLabel: unknown = Object.hasOwn(node, JsonSchema.rdfsLabel) ? node[JsonSchema.rdfsLabel] : null;
    if (rdfsLabel !== null && typeof rdfsLabel !== 'string') {
      throw new Error(`The ${JsonSchema.rdfsLabel} of a controlled-term default must be a string.`);
    }
    if (rdfsLabel === null || rdfsLabel === '') {
      throw new Error(`A controlled-term default must state a ${JsonSchema.rdfsLabel} that is not empty.`);
    }
    return ModelDrafts.create(() => new ControlledTermDefaultValue(termUri, rdfsLabel));
  }
}
