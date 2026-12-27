import { durationKeys } from '../../../policy/DurationPolicy';
import { stringifySchema } from './stringifySchema';
import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { ValueConstraintRules } from '../../../model/cedar/value-constraint/ValueConstraintRules';
import { ValueConstraintCodedEntryCodec } from '../../../model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import { CedarYamlWriters } from '../yaml/CedarYamlWriters';
import { JsonAbstractArtifactWriter } from './JsonAbstractArtifactWriter';
import { CedarJsonWriters } from './CedarJsonWriters';

export class JsonValueConstraintWriter extends JsonAbstractArtifactWriter {
  private yamlWriters: CedarYamlWriters | null = null;

  private constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  private getYamlWriters(): CedarYamlWriters {
    if (this.yamlWriters === null) {
      this.yamlWriters = CedarYamlWriters.getStrict();
    }
    return this.yamlWriters;
  }

  public static getFor(behavior: JsonWriterBehavior, writers: CedarJsonWriters): JsonValueConstraintWriter {
    return new JsonValueConstraintWriter(behavior, writers);
  }

  public getAsJsonString(constraint: ValueConstraint, indent: number = 2): string {
    return stringifySchema(this.getAsJsonNode(constraint), indent);
  }

  public getAsJsonNode(constraint: ValueConstraint): JsonNode {
    ValueConstraintRules.assertValid(constraint.rules);

    const vcNode: JsonNode = {
      [CedarModel.datatype]: constraint.rules.datatype.getValue(),
    };
    if (constraint.rules.datatype.isDuration()) {
      const rules = constraint.rules.durationRules();
      for (const k of durationKeys) if (rules[k] != null) vcNode[k] = rules[k];
    } else if (constraint.rules.datatype.isTemporal()) {
      for (const key of ['granularity', 'timezoneEnabled'] as const) if (constraint.rules[key] != null) vcNode[key] = constraint.rules[key];
    } else if (constraint.rules.datatype.isText()) {
      if (constraint.rules.minLength !== null) {
        vcNode[CedarModel.minLength] = constraint.rules.minLength;
      }
      if (constraint.rules.maxLength !== null) {
        vcNode[CedarModel.maxLength] = constraint.rules.maxLength;
      }
      if (constraint.rules.regex !== null) {
        vcNode[CedarModel.regex] = constraint.rules.regex;
      }
    } else if (constraint.rules.datatype.isNumeric()) {
      if (constraint.rules.unit !== null) {
        vcNode[CedarModel.unit] = constraint.rules.unit;
      }
      if (constraint.rules.minValue !== null) {
        vcNode[CedarModel.minValue] = constraint.rules.minValue;
      }
      if (constraint.rules.maxValue !== null) {
        vcNode[CedarModel.maxValue] = constraint.rules.maxValue;
      }
      if (constraint.rules.decimalPlaces !== null) {
        vcNode[CedarModel.decimalPlaces] = constraint.rules.decimalPlaces;
      }
    } else if (constraint.rules.datatype.isIri()) {
      vcNode[CedarModel.values] = ValueConstraintCodedEntryCodec.writeEntries(constraint.rules.values, this.getYamlWriters(), 'json');
      // An empty exclude list removes nothing and is written as an absent key.
      if (constraint.rules.exclude.length > 0) {
        vcNode[CedarModel.exclude] = ValueConstraintCodedEntryCodec.writeEntries(constraint.rules.exclude, this.getYamlWriters(), 'json');
      }
      // False is the default and is written as an absent key, as every definition before the key was.
      if (constraint.rules.includeInactive) {
        vcNode[CedarModel.ValueConstraints.includeInactive] = true;
      }
    }

    const context = JsonTemplateFieldContentDynamic.createContext();
    if (constraint.language !== Language.NULL) {
      context[JsonSchema.atLanguage] = this.atomicWriter.write(constraint.language);
    }

    const skosObject: JsonNode = JsonNode.getEmpty();
    if (constraint.skos_prefLabel !== null) {
      skosObject[CedarModel.skosPrefLabel] = constraint.skos_prefLabel;
    }
    if (constraint.skos_altLabel !== null && constraint.skos_altLabel.length > 0) {
      skosObject[CedarModel.skosAltLabel] = [...constraint.skos_altLabel];
    }

    const statusAndVersion: JsonNode = JsonNode.getEmpty();
    if (constraint.pav_version !== PavVersion.NULL) {
      statusAndVersion[JsonSchema.pavVersion] = this.atomicWriter.write(constraint.pav_version);
    }
    if (constraint.bibo_status !== BiboStatus.NULL) {
      statusAndVersion[JsonSchema.biboStatus] = this.atomicWriter.write(constraint.bibo_status);
    }

    const previousVersion: JsonNode = JsonNode.getEmpty();
    if (constraint.pav_previousVersion !== CedarArtifactId.NULL) {
      previousVersion[JsonSchema.pavPreviousVersion] = this.atomicWriter.write(constraint.pav_previousVersion);
    }

    const schemaIdentifier: JsonNode = JsonNode.getEmpty();
    if (constraint.schema_identifier !== null && constraint.schema_identifier !== '') {
      schemaIdentifier[JsonSchema.schemaIdentifier] = constraint.schema_identifier;
    }

    const rendering = constraint.extensions.applyJson({
      [JsonSchema.atId]: this.atomicWriter.write(constraint.at_id),
      [JsonSchema.atType]: this.atomicWriter.write(constraint.cedarArtifactType),
      [JsonSchema.atContext]: context,
      ...this.macroAnnotations(constraint),
      ...this.macroSchemaNameAndDescription(constraint),
      ...this.macroProvenance(constraint, this.atomicWriter),
      ...skosObject,
      ...statusAndVersion,
      ...previousVersion,
      ...this.macroDerivedFrom(constraint),
      [JsonSchema.schemaVersion]: this.atomicWriter.write(SchemaVersion.EXTENDED),
      ...schemaIdentifier,
      [CedarModel.valueConstraints]: vcNode,
    });
    return this.nestAnnotations(rendering, constraint);
  }
}
