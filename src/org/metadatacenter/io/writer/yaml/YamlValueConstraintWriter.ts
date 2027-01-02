import { isGranularityKey, yamlGranularity } from '../../../model/cedar/constants/YamlGranularity';
import { durationKeys } from '../../../policy/DurationPolicy';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { ValueConstraintRules } from '../../../model/cedar/value-constraint/ValueConstraintRules';
import { ValueConstraintCodedEntryCodec } from '../../../model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import { YamlWriterBehavior } from '../../../behavior/YamlWriterBehavior';
import { SimpleYamlSerializer } from './SimpleYamlSerializer';
import { YamlAbstractArtifactWriter } from './YamlAbstractArtifactWriter';
import { SchemaYamlWriters } from './SchemaYamlWriters';

export class YamlValueConstraintWriter extends YamlAbstractArtifactWriter {
  private constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  public static getFor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters): YamlValueConstraintWriter {
    return new YamlValueConstraintWriter(behavior, writers);
  }

  public getAsYamlString(constraint: ValueConstraint, isCompact: boolean = false): string {
    return SimpleYamlSerializer.serialize(this.getYamlAsJsonNode(constraint, isCompact));
  }

  /** Minimal authoring YAML form: omits root `id`, `status`, `version`, `modelVersion`, and provenance. */
  public getAsMinimalYamlString(constraint: ValueConstraint): string {
    return SimpleYamlSerializer.serialize(this.getMinimalYamlAsJsonNode(constraint));
  }

  public getMinimalYamlAsJsonNode(constraint: ValueConstraint): JsonNode {
    return this.buildYamlNode(constraint, true, false);
  }

  public getYamlAsJsonNode(constraint: ValueConstraint, isCompact: boolean = false): JsonNode {
    return this.buildYamlNode(constraint, isCompact, true);
  }

  private buildYamlNode(constraint: ValueConstraint, isCompact: boolean, includeRootId: boolean): JsonNode {
    if (constraint.schema_name === null || constraint.schema_name === '') {
      throw new Error('A value constraint must have a name.');
    }
    ValueConstraintRules.assertValid(constraint.rules);

    const node: JsonNode = {
      [YamlKeys.type]: YamlArtifactType.VALUE_CONSTRAINT.getValue(),
    };
    if (constraint.language !== Language.NULL) {
      node[YamlKeys.language] = this.atomicWriter.write(constraint.language);
    }
    node[YamlKeys.name] = constraint.schema_name;
    if (constraint.schema_description !== '') {
      node[YamlKeys.description] = constraint.schema_description;
    }
    if (constraint.schema_identifier !== null) {
      node[YamlKeys.identifier] = constraint.schema_identifier;
    }
    if (includeRootId && constraint.at_id !== CedarArtifactId.NULL) {
      node[YamlKeys.id] = this.atomicWriter.write(constraint.at_id);
    }
    if (!isCompact) {
      if (constraint.bibo_status !== BiboStatus.NULL) {
        node[YamlKeys.status] = this.atomicWriter.write(constraint.bibo_status);
      }
      if (constraint.pav_version !== PavVersion.NULL) {
        node[YamlKeys.version] = this.atomicWriter.write(constraint.pav_version);
      }
      node[YamlKeys.modelVersion] = this.atomicWriter.write(SchemaVersion.EXTENDED);
    }
    if (constraint.skos_prefLabel !== null) {
      node[YamlKeys.prefLabel] = constraint.skos_prefLabel;
    }
    if (constraint.skos_altLabel !== null && constraint.skos_altLabel.length > 0) {
      node[YamlKeys.altLabels] = [...constraint.skos_altLabel];
    }

    node[YamlKeys.datatype] = constraint.rules.datatype.getValue();
    if (constraint.rules.datatype.isDuration()) {
      const rules = constraint.rules.durationRules();
      for (const k of durationKeys) if (rules[k] != null) node[k] = isGranularityKey(k) ? yamlGranularity(rules[k]) : rules[k];
    } else if (constraint.rules.datatype.isTemporal()) {
      if (constraint.rules.granularity != null) node[YamlKeys.granularity] = yamlGranularity(constraint.rules.granularity);
      if (constraint.rules.timezoneEnabled != null) node[YamlKeys.timezoneEnabled] = constraint.rules.timezoneEnabled;
    } else if (constraint.rules.datatype.isText()) {
      if (constraint.rules.minLength !== null) {
        node[YamlKeys.minLength] = constraint.rules.minLength;
      }
      if (constraint.rules.maxLength !== null) {
        node[YamlKeys.maxLength] = constraint.rules.maxLength;
      }
      if (constraint.rules.regex !== null) {
        node[YamlKeys.regex] = constraint.rules.regex;
      }
    } else if (constraint.rules.datatype.isNumeric()) {
      if (constraint.rules.unit !== null) {
        node[YamlKeys.unit] = constraint.rules.unit;
      }
      if (constraint.rules.minValue !== null) {
        node[YamlKeys.minValue] = constraint.rules.minValue;
      }
      if (constraint.rules.maxValue !== null) {
        node[YamlKeys.maxValue] = constraint.rules.maxValue;
      }
      if (constraint.rules.decimalPlaces !== null) {
        node[YamlKeys.decimalPlaces] = constraint.rules.decimalPlaces;
      }
    } else if (constraint.rules.datatype.isIri()) {
      node[YamlKeys.values] = ValueConstraintCodedEntryCodec.writeEntries(constraint.rules.values, this.writers);
      // An empty exclude list removes nothing and is written as an absent key.
      if (constraint.rules.exclude.length > 0) {
        node[YamlKeys.exclude] = ValueConstraintCodedEntryCodec.writeEntries(constraint.rules.exclude, this.writers);
      }
      // False is the default and is written as an absent key, as every definition before the key was.
      if (constraint.rules.includeInactive) {
        node[YamlKeys.Controlled.includeInactive] = true;
      }
    }

    if (!isCompact && constraint.pav_previousVersion !== CedarArtifactId.NULL) {
      node[YamlKeys.previousVersion] = this.atomicWriter.write(constraint.pav_previousVersion);
    }
    Object.assign(
      node,
      this.macroDerivedFrom(constraint, isCompact),
      this.macroProvenance(constraint, isCompact),
      this.macroAnnotations(constraint),
    );

    return node;
  }
}
