import { optionalText, requiredText, yamlMappings, yamlInteger } from '../../../../../io/reader/yaml/YamlFieldValues';
import { positioned, yamlKind } from '../../../../../io/reader/yaml/YamlRefusals';
import { StandaloneIriPolicy } from '../../../../../policy/StandaloneIriPolicy';
import { actionSystem, readYamlBinding } from '../../../value-constraint/YamlVocabulary';
import { refuseRepeatedEntries } from '../../../value-constraint/ValueConstraintCodedEntryCodec';
import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { ControlledTermField } from './ControlledTermField';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { BioportalTermType } from '../../../types/bioportal-types/BioportalTermType';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlValues } from '../../../constants/YamlValues';
import { ControlledTermOntologyBuilder } from './value-constraint/ontology/ControlledTermOntologyBuilder';
import { ControlledTermClassBuilder } from './value-constraint/class/ControlledTermClassBuilder';
import { ControlledTermBranchBuilder } from './value-constraint/branch/ControlledTermBranchBuilder';
import { ControlledTermActionBuilder } from './value-constraint/action/ControlledTermActionBuilder';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import { ControlledTermFieldImpl } from './ControlledTermFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { Iri } from '../../../types/wrapped-types/Iri';
import { ControlledTermVersion } from './value-constraint/ControlledTermVersion';
import { ConstraintLinks, readConstraintLinks } from './value-constraint/ConstraintLinks';
import { JavaStrings } from '../../../util/JavaStrings';
import { refuseEmptyYamlUri } from '../../../../../io/reader/yaml/YamlEmptyUri';
import { readBranchOperator } from './value-constraint/branch/BranchOperator';
import { readIncludeInactive } from './value-constraint/IncludeInactive';
import { JsonSourcePolicy } from '../../../../../policy/JsonSourcePolicy';

/** The kinds a `values:` entry can state, spelled as the writer spells them. */
const VALUE_CONSTRAINT_TYPES: readonly string[] = [
  YamlValues.Controlled.ontology,
  YamlValues.Controlled.term,
  YamlValues.Controlled.branch,
];

const isMapping = (value: unknown): value is JsonNode => value !== null && typeof value === 'object' && !Array.isArray(value);

export class YamlFieldReaderControlledTerm extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): ControlledTermField {
    const field = ControlledTermFieldImpl.buildEmpty();

    // A YAML field states composition only by binding a standalone definition through `constraint`.
    // The bound field names the exact revision and carries no rules of its own, and an inline field
    // keeps the flat entries, so a field-wide exclusion is never dropped silently.
    if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.exclude)) {
      throw new Error(
        `A field-wide "exclude" is permitted only in a standalone value constraint, which a field binds through "${YamlKeys.constraint}", at ${path.add(YamlKeys.exclude).toPointer()}.`,
      );
    }

    if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.constraint)) {
      if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.values)) {
        throw new Error(
          `A bound field takes its rules from "${YamlKeys.constraint}" and states no "${YamlKeys.values}" at ${path.add(YamlKeys.values).toPointer()}.`,
        );
      }
      const defaultNode: JsonNode | null = ReaderUtil.getNodeOrNull(fieldSourceObject, YamlKeys.default);
      if (defaultNode !== null) {
        mutable(field.valueConstraints).defaultValue = YamlFieldReaderControlledTerm.readDefault(defaultNode, path.add(YamlKeys.default));
      }
      return field;
    }

    // Both readers infer iri on an inline field. Both writers state it explicitly.
    const datatype: unknown = fieldSourceObject[YamlKeys.datatype];
    if (datatype !== undefined && datatype !== YamlValues.iri) {
      throw new Error(
        `A controlled-term field's datatype is ${YamlValues.iri}, not ${JsonSourcePolicy.shown(datatype)}, at ${path.add(YamlKeys.datatype).toPointer()}.`,
      );
    }

    const values: JsonNode[] = yamlMappings(fieldSourceObject, YamlKeys.values, path);
    values.forEach((valueNode, index) => {
      const at = path.add(YamlKeys.values, index);
      YamlFieldReaderControlledTerm.assertValueConstraintType(valueNode, at.add(YamlKeys.type));
      positioned(at.toPointer(), () => this.readValueConstraint(valueNode, field, at));
    });
    refuseRepeatedEntries(values, path.add(YamlKeys.values));

    // An absent key leaves the read vocabulary unchanged, so a field written before the key existed
    // reads exactly as it did.
    if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.Controlled.includeInactive)) {
      mutable(field.valueConstraints).includeInactive = readIncludeInactive(
        fieldSourceObject[YamlKeys.Controlled.includeInactive],
        path.add(YamlKeys.Controlled.includeInactive).toPointer(),
      );
    }

    const defaultNode: JsonNode | null = ReaderUtil.getNodeOrNull(fieldSourceObject, YamlKeys.default);
    if (defaultNode !== null) {
      mutable(field.valueConstraints).defaultValue = YamlFieldReaderControlledTerm.readDefault(defaultNode, path.add(YamlKeys.default));
    }

    const actions: JsonNode[] = yamlMappings(fieldSourceObject, YamlKeys.actions, path);
    actions.forEach((actionNode, index) => {
      const at = path.add(YamlKeys.actions, index);
      const action = positioned(at.toPointer(), () => this.readAction(actionNode, field, at));
      if (field.valueConstraints.actions.some((earlier) => YamlFieldReaderControlledTerm.sameAction(earlier, action)))
        throw new Error(`This action repeats an earlier one at ${at.toPointer()}.`);
      mutable(field.valueConstraints.actions).push(action);
    });
    return field;
  }

  /** A default states a term by its IRI and its label, and the Java reader requires both. */
  private static readDefault(node: JsonNode, path: JsonPath): ControlledTermDefaultValue {
    return positioned(path.toPointer(), () => {
      if (!isMapping(node)) throw new Error(`Expected a mapping, not ${yamlKind(node)} at ${path.toPointer()}.`);
      refuseEmptyYamlUri(node, YamlKeys.id, YamlKeys.id, true);
      const uri = ReaderUtil.getStandaloneURI(node, YamlKeys.id);
      const label = requiredText(node, YamlKeys.label, path);
      return ModelDrafts.create(() => new ControlledTermDefaultValue(uri, label));
    });
  }

  private readAction(actionNode: JsonNode, field: ControlledTermField, at: JsonPath): ControlledTermAction {
    refuseEmptyYamlUri(actionNode, YamlKeys.Controlled.termIri, YamlKeys.Controlled.termIri, true);
    // The meta-schema requires an action's source URI, which need not be an identifier: the legacy
    // editor writes "template" there for one of the template's own classes.
    const { source, type, vocabulary } = readYamlBinding(actionNode, at, true);
    const listed = type === BioportalTermType.VALUE;
    if (!listed && vocabulary[YamlKeys.Controlled.system] !== actionSystem(source, field.valueConstraints)) {
      throw new Error(
        'Expected the field vocabulary system or bioportal for an unmatched acronym at ' +
          at.add(YamlKeys.Controlled.vocabulary, YamlKeys.Controlled.system).toPointer(),
      );
    }
    const location = listed ? actionNode : vocabulary;
    const key = listed ? YamlKeys.Controlled.sourceServiceUri : YamlKeys.Controlled.serviceUri;
    const sourceUri = positioned((listed ? at : at.add(YamlKeys.Controlled.vocabulary)).toPointer(), () => {
      refuseEmptyYamlUri(location, key, key, true);
      return ReaderUtil.getURI(location, key);
    });
    return (
      new ControlledTermActionBuilder()
        .withAction(
          positioned(at.add(YamlKeys.action).toPointer(), () =>
            ControlledTermAction.forAction(Object.hasOwn(actionNode, YamlKeys.action) ? actionNode[YamlKeys.action] : undefined),
          ),
        )
        .withSource(source)
        .withType(type)
        .withTermUri(ReaderUtil.getStandaloneURI(actionNode, YamlKeys.Controlled.termIri))
        // Java holds an action's position as an optional `int`, so a fraction or a number past its range is refused.
        .withTo(yamlInteger(actionNode, YamlKeys.Controlled.to, at))
        .withSourceUri(sourceUri)
        .build()
    );
  }

  /** Whether two actions state the same operation on the same term, as the meta-schemas' `uniqueItems` compares them. */
  private static sameAction(a: ControlledTermAction, b: ControlledTermAction): boolean {
    return (
      a.action === b.action &&
      a.to === b.to &&
      a.source === b.source &&
      a.type === b.type &&
      a.termUri.getValue() === b.termUri.getValue() &&
      a.sourceUri.getValue() === b.sourceUri.getValue()
    );
  }

  /** Read one `values:` entry, at `entryPath`, into `field` as the constraint its `type` names. */
  private readValueConstraint(valueNode: JsonNode, field: ControlledTermField, entryPath: JsonPath): void {
    const type = ReaderUtil.getString(valueNode, YamlKeys.type);
    const binding = readYamlBinding(valueNode, entryPath, type === YamlValues.Controlled.term);
    const { vocabulary, source } = binding;
    if (type === YamlValues.Controlled.ontology) {
      const ontologyBuilder = new ControlledTermOntologyBuilder()
        .withAcronym(source)
        .withName(ReaderUtil.getStringOrEmpty(vocabulary, YamlKeys.name))
        .withUri(this.ontologyUri(vocabulary, entryPath.add(YamlKeys.Controlled.vocabulary)))
        .withNumTerms(yamlInteger(valueNode, YamlKeys.Controlled.termCount, entryPath));
      if (YamlKeyTracking.hasExtension(valueNode, YamlKeys.Controlled.exclusions)) {
        const exclusions: unknown = valueNode[YamlKeys.Controlled.exclusions];
        const at = entryPath.add(YamlKeys.Controlled.exclusions).toPointer();
        if (!Array.isArray(exclusions) || exclusions.length === 0) throw new Error(`Expected a list of IRIs at ${at}.`);
        const seen = new Set<string>();
        exclusions.forEach((item: unknown, index) => {
          if (typeof item !== 'string') throw new Error(`Expected an IRI, not ${yamlKind(item)} at ${at}/${index}.`);
          if (!StandaloneIriPolicy.isStandalone(item))
            throw new Error(`Excluded term "${item}" ${StandaloneIriPolicy.requirement(item)} at ${at}/${index}.`);
          if (seen.has(item)) throw new Error(`Excluded term ${item} occurs more than once at ${at}/${index}.`);
          seen.add(item);
          ontologyBuilder.addExclusion(item);
        });
      }
      this.readSourceAndVersion(valueNode, vocabulary, entryPath.add(YamlKeys.Controlled.vocabulary), ontologyBuilder);
      mutable(field.valueConstraints.ontologies).push(ontologyBuilder.build());
    } else if (type === YamlValues.Controlled.term) {
      const prefLabel = requiredText(valueNode, YamlKeys.Controlled.termLabel, entryPath);
      // A display label of the template's own where the author set one, the ontology's preferred
      // label otherwise.
      const displayLabel = optionalText(valueNode, YamlKeys.Controlled.termDisplayLabel, entryPath);
      refuseEmptyYamlUri(valueNode, YamlKeys.Controlled.termIri, YamlKeys.Controlled.termIri, true);
      const classBuilder = new ControlledTermClassBuilder()
        .withUri(ReaderUtil.getStandaloneURI(valueNode, YamlKeys.Controlled.termIri))
        .withSource(source)
        .withLabel(displayLabel ?? prefLabel)
        .withPrefLabel(prefLabel)
        .withType(binding.type);
      this.readSourceAndVersion(valueNode, vocabulary, entryPath.add(YamlKeys.Controlled.vocabulary), classBuilder);
      mutable(field.valueConstraints.classes).push(classBuilder.build());
    } else if (type === YamlValues.Controlled.branch) {
      refuseEmptyYamlUri(valueNode, YamlKeys.Controlled.termBaseIri, YamlKeys.Controlled.termBaseIri, true);
      const branchBuilder = new ControlledTermBranchBuilder()
        .withUri(ReaderUtil.getStandaloneURI(valueNode, YamlKeys.Controlled.termBaseIri))
        .withSource(ReaderUtil.getStringOrEmpty(vocabulary, YamlKeys.name))
        .withName(requiredText(valueNode, YamlKeys.Controlled.termBaseLabel, entryPath))
        .withAcronym(source)
        .withMaxDepth(yamlInteger(valueNode, YamlKeys.Controlled.termMaxDepth, entryPath) ?? 0);
      if (YamlKeyTracking.hasExtension(valueNode, YamlKeys.Controlled.operator)) {
        branchBuilder.withOperator(
          readBranchOperator(valueNode[YamlKeys.Controlled.operator], entryPath.add(YamlKeys.Controlled.operator).toPointer()),
        );
      }
      this.readSourceAndVersion(valueNode, vocabulary, entryPath.add(YamlKeys.Controlled.vocabulary), branchBuilder);
      mutable(field.valueConstraints.branches).push(branchBuilder.build());
    }
  }

  /**
   * An inline entry can name an ontology, a branch or a term. References and
   * intersections belong to a standalone constraint. Check the discriminator
   * before dispatch so an unknown type cannot silently remove a constraint.
   */
  private static assertValueConstraintType(valueNode: unknown, path: JsonPath): void {
    if (!isMapping(valueNode) || !Object.hasOwn(valueNode, YamlKeys.type)) {
      throw new Error(`An entry states its type: ${VALUE_CONSTRAINT_TYPES.slice(0, 2).join(', ')} or branch at ${path.toPointer()}.`);
    }
    const type: unknown = valueNode[YamlKeys.type];
    if (typeof type !== 'string' || !VALUE_CONSTRAINT_TYPES.includes(type)) {
      const shown = typeof type === 'string' ? type : JSON.stringify(type);
      if (type === YamlValues.Controlled.intersection || type === YamlValues.Controlled.reference) {
        throw new Error(
          `Composition operator "${shown}" is permitted only in a standalone value constraint, which a field binds through "${YamlKeys.constraint}", at ${path.toPointer()}.`,
        );
      }
      throw new Error(
        `Invalid value constraint type "${shown}" at ${path.toPointer()}. A value constraint type is one of ontology, term or branch.`,
      );
    }
  }

  /**
   * The service address the entry states, held to the identifier rule as Java holds it, or null where it
   * states none. No address is derived from the acronym.
   */
  private ontologyUri(node: JsonNode, path: JsonPath): Iri | null {
    if (optionalText(node, YamlKeys.Controlled.serviceUri, path) === null) {
      return null;
    }
    return positioned(path.toPointer(), () => {
      refuseEmptyYamlUri(node, YamlKeys.Controlled.serviceUri);
      return ReaderUtil.getIdentifierURI(node, YamlKeys.Controlled.serviceUri);
    });
  }

  /**
   * The keys every constraint kind shares: which vocabulary, on which system, at which snapshot. A
   * source IRI stated as the empty string is refused, as Java refuses it, rather than read as none.
   */
  private readSourceAndVersion(valueNode: JsonNode, vocabulary: JsonNode, vocabularyPath: JsonPath, builder: SourceExplicitBuilder): void {
    const sourceIri = positioned(vocabularyPath.toPointer(), () => {
      refuseEmptyYamlUri(vocabulary, YamlKeys.iri);
      return ReaderUtil.getURI(vocabulary, YamlKeys.iri);
    });
    if (!sourceIri.isEmpty()) {
      builder.withIri(sourceIri);
    }
    builder.withSourceSystem(ReaderUtil.getString(vocabulary, YamlKeys.Controlled.system));

    builder.withVersion(this.readVersion(vocabulary[YamlKeys.version], vocabularyPath.add(YamlKeys.version)));
    builder.withLinks(readConstraintLinks(valueNode[YamlKeys.Controlled.links]));
  }

  /** A pin names an exact snapshot. Only omission and the literal latest leave it unpinned. */
  private readVersion(versionNode: unknown, path: JsonPath): ControlledTermVersion | null {
    if (versionNode === undefined || versionNode === 'latest') return null;
    if (!isMapping(versionNode)) throw new Error(`A version must be a mapping or the string "latest" at ${path.toPointer()}.`);
    const id = requiredText(versionNode, YamlKeys.Controlled.versionId, path);
    if (JavaStrings.isBlank(id)) {
      throw new Error(`A pinned version's id must not be blank at ${path.add(YamlKeys.Controlled.versionId).toPointer()}.`);
    }
    const effectiveDate = optionalText(versionNode, YamlKeys.Controlled.versionEffectiveDate, path);
    const declaredVersion = optionalText(versionNode, YamlKeys.Controlled.versionDeclaredVersion, path);
    return ModelDrafts.create(() => new ControlledTermVersion(id, effectiveDate, declaredVersion));
  }
}

/** What the four constraint builders have in common, which is what the shared keys are read into. */
interface SourceExplicitBuilder {
  withIri(iri: Iri | null): unknown;
  withSourceSystem(sourceSystem: string | null): unknown;
  withLinks(links: ConstraintLinks | null): unknown;
  withVersion(version: ControlledTermVersion | null): unknown;
}
