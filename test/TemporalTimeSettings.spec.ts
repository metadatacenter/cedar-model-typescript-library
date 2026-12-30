import { ModelCopies } from '../src';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CedarWriters, JsonNode, JsonTemplateFieldReader, TemplateField, TemporalField, TemporalGranularity, TimeFormat } from '../src';

/**
 * A time format and a time zone setting belong to a temporal field whose granularity has a time. A field
 * with a year, month or day granularity writes neither, in JSON or YAML, even when its model states them.
 * The Java library writes the stored date field below the same way, without its default.
 */
function stored(granularity: TemporalGranularity): JsonNode {
  const document = JSON.parse(
    readFileSync(join(__dirname, '..', 'cedar-test-artifacts', 'artifacts', 'fields', '003', 'field-003.json'), 'utf8'),
  );
  // The stored default is a date, which only a day granularity admits.
  delete document._valueConstraints.defaultValue;
  if (TemporalGranularity.hasTime(granularity)) document._valueConstraints.temporalType = 'xsd:dateTime';
  return document;
}

const isTemporal = (model: TemplateField): model is TemporalField => 'temporalGranularity' in model;

function field(granularity: TemporalGranularity): TemporalField {
  const model = JsonTemplateFieldReader.getFebruary2024().readFromObject(stored(granularity)).field;
  if (!isTemporal(model)) throw new Error('field-003 is a temporal field');
  return ModelCopies.withChanges(model, { temporalGranularity: granularity, inputTimeFormat: TimeFormat.H12, timezoneEnabled: false });
}

function written(model: TemporalField): { ui: JsonNode; yaml: string[] } {
  const json = CedarWriters.json().getStrict().getFieldWriterForField(model).getAsJsonNode(model);
  const yaml = CedarWriters.yaml().getStrict().getFieldWriterForField(model).getAsYamlString(model);
  return {
    ui: json['_ui'] as JsonNode,
    yaml: yaml.split('\n').filter((line) => /^(granularity|inputTimeFormat|timezoneEnabled):/.test(line)),
  };
}

describe('the time settings of a temporal field', () => {
  test.each([TemporalGranularity.YEAR, TemporalGranularity.MONTH, TemporalGranularity.DAY])(
    'are left out at %s granularity',
    (granularity) => {
      const out = written(field(granularity));
      expect(out.ui).toEqual({ inputType: 'temporal', temporalGranularity: granularity.getValue() });
      expect(out.yaml).toEqual([
        `granularity: ${granularity === TemporalGranularity.DECIMAL_SECOND ? 'fractional-second' : granularity.getValue()}`,
      ]);
    },
  );

  test.each([TemporalGranularity.HOUR, TemporalGranularity.MINUTE, TemporalGranularity.SECOND, TemporalGranularity.DECIMAL_SECOND])(
    'are written at %s granularity, a false time zone setting included',
    (granularity) => {
      const out = written(field(granularity));
      expect(out.ui).toEqual({
        inputType: 'temporal',
        temporalGranularity: granularity.getValue(),
        inputTimeFormat: '12h',
        timezoneEnabled: false,
      });
      expect(out.yaml).toEqual([
        `granularity: ${granularity === TemporalGranularity.DECIMAL_SECOND ? 'fractional-second' : granularity.getValue()}`,
        'inputTimeFormat: 12h',
        'timezoneEnabled: false',
      ]);
    },
  );
});
