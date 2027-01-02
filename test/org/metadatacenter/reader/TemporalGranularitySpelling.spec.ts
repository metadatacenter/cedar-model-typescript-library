import {
  CedarBuilders,
  CedarWriters,
  ChildDeploymentInfo,
  JsonNode,
  JsonPath,
  JsonTemplateFieldReader,
  JsonTemplateReader,
  TemplateChild,
  TemporalField,
  TemporalGranularity,
  TemporalType,
  TimeFormat,
  YamlTemplateFieldReader,
  YamlTemplateReader,
} from '../../../../src';
import { TemporalFieldImpl } from '../../../../src/org/metadatacenter/model/cedar/field/dynamic/temporal/TemporalFieldImpl';

/**
 * A temporal field's granularity and input time format are each one of the constants the model
 * defines, with fractional-second in YAML for JSON's decimalSecond. Java's readers refuse any other spelling, a case
 * variant among them. They look the spelling up among the model's values before they match it to a
 * constant. These readers read a spelling they did not know as no value, and the writers then left the
 * key out, so a field read as one thing was written back as another. Java also refuses a temporal
 * field that states no granularity, and so do these readers. An input time format is optional.
 */
const temporal = (dateOnly: boolean = false): TemporalField =>
  (dateOnly
    ? CedarBuilders.temporalFieldBuilder().withTemporalType(TemporalType.DATE).withTemporalGranularity(TemporalGranularity.DAY)
    : CedarBuilders.temporalFieldBuilder()
        .withTemporalType(TemporalType.DATETIME)
        .withTemporalGranularity(TemporalGranularity.SECOND)
        .withInputTimeFormat(TimeFormat.H12)
  )
    .withSchemaName('When')
    .withAtId('https://repo.metadatacenter.org/template-fields/t1')
    .build();
const inTemplate = (field: TemporalField) =>
  CedarBuilders.templateBuilder()
    .withSchemaName('T')
    .addChild(field, field.createDeploymentBuilder('C').withIri('https://example.org/properties/c').build())
    .build();

type Key = 'granularity' | 'inputTimeFormat';
const MISSING = 'A temporal field must have a granularity.';
const KEYS: Record<Key, { json: string; refusal: string }> = {
  granularity: { json: 'temporalGranularity', refusal: 'Invalid granularity' },
  inputTimeFormat: { json: 'inputTimeFormat', refusal: 'Invalid input time format' },
};
type Source = 'string' | 'object';
type Form = 'json' | 'yaml' | 'compact';

const valueOf = (key: Key, field: TemplateChild | null): string | null => {
  if (!(field instanceof TemporalFieldImpl)) throw new Error('Expected a temporal field');
  return key === 'granularity' ? field.temporalGranularity.getValue() : field.inputTimeFormat.getValue();
};
const plain = (node: unknown): JsonNode => JSON.parse(JSON.stringify(node));
/** Set `key` in `node` to `value`, or remove the key when `value` is undefined. */
const put = (node: JsonNode, key: string, value: unknown): void => {
  if (value === undefined) {
    delete node[key];
  } else {
    node[key] = value as JsonNode;
  }
};
/**
 * The YAML document with `key` respelled as `value`, or without the key when `value` is undefined.
 * JSON's spelling of a scalar, a list or a mapping is also YAML's.
 */
const respell = (yaml: string, key: Key, value: unknown): string => {
  const line = new RegExp(`^(\\s*)${key}: .*\\n`, 'm');
  const respelled = yaml.replace(line, value === undefined ? '' : `$1${key}: ${JSON.stringify(value)}\n`);
  if (respelled === yaml) throw new Error(`The document states no ${key}`);
  return respelled;
};

/**
 * The field, written in `form` with `key` spelled as given, or without `key` when the spelling is
 * undefined, read back from `source`, standalone or as a child.
 */
const readBack = (form: Form, key: Key, spelling: unknown, asChild: boolean, source: Source): string | null => {
  const dateOnly = key === 'granularity' && (spelling === 'year' || spelling === 'month' || spelling === 'day');
  const field = temporal(dateOnly);
  if (form === 'json') {
    const writers = CedarWriters.json().getStrict();
    if (!asChild) {
      const json = plain(writers.getFieldWriterForField(field).getAsJsonNode(field));
      put(json._ui as JsonNode, KEYS[key].json, spelling);
      const reader = JsonTemplateFieldReader.getStrict();
      return valueOf(key, (source === 'string' ? reader.readFromString(JSON.stringify(json)) : reader.readFromObject(json)).field);
    }
    const json = plain(writers.getTemplateWriter().getAsJsonNode(inTemplate(field)));
    put((json.properties as Record<string, JsonNode>).C._ui as JsonNode, KEYS[key].json, spelling);
    const reader = JsonTemplateReader.getStrict();
    const result = source === 'string' ? reader.readFromString(JSON.stringify(json)) : reader.readFromObject(json);
    return valueOf(key, result.template.getChild('C'));
  }
  const compact = form === 'compact';
  const writers = CedarWriters.yaml().getStrict();
  if (!asChild) {
    const writer = writers.getFieldWriterForField(field);
    const reader = compact ? YamlTemplateFieldReader.getStrictForCompact() : YamlTemplateFieldReader.getStrict();
    if (source === 'string') {
      return valueOf(key, reader.readFromString(respell(writer.getAsYamlString(field, compact), key, spelling)).field);
    }
    const node = plain(writer.getYamlAsJsonNode(field, ChildDeploymentInfo.empty(), compact));
    put(node, key, spelling);
    return valueOf(key, reader.readFromObject(node, ChildDeploymentInfo.empty(), new JsonPath()).field);
  }
  const template = inTemplate(field);
  const writer = writers.getTemplateWriter();
  const reader = compact ? YamlTemplateReader.getStrictForCompact() : YamlTemplateReader.getStrict();
  if (source === 'string') {
    return valueOf(key, reader.readFromString(respell(writer.getAsYamlString(template, compact), key, spelling)).template.getChild('C'));
  }
  const node = plain(writer.getYamlAsJsonNode(template, compact));
  put((node.children as JsonNode[])[0], key, spelling);
  return valueOf(key, reader.readFromObject(node).template.getChild('C'));
};

const PATHS: [Form, boolean, Source][] = [];
for (const form of ['json', 'yaml', 'compact'] as Form[]) {
  for (const asChild of [false, true]) {
    for (const source of ['string', 'object'] as Source[]) {
      PATHS.push([form, asChild, source]);
    }
  }
}

describe.each(PATHS)('read as %s (as a child: %s, from a %s)', (form: Form, asChild: boolean, source: Source) => {
  test.each([
    ...TemporalGranularity.values().map((granularity) => ['granularity', granularity.getValue() as string]),
    ...TimeFormat.values().map((format) => ['inputTimeFormat', format.getValue() as string]),
  ])('a %s of %s reads as that constant', (key: string, spelling: string) => {
    const wire = form !== 'json' && spelling === 'decimalSecond' ? 'fractional-second' : spelling;
    expect(readBack(form, key as Key, wire, asChild, source)).toBe(spelling);
  });

  it('refuses the fractional second spelling of the other format', () => {
    expect(() => readBack(form, 'granularity', form === 'json' ? 'fractional-second' : 'decimalSecond', asChild, source)).toThrow();
  });

  test.each([
    ['granularity', 'Day'],
    ['granularity', 'SECOND'],
    ['granularity', 'decimalsecond'],
    ['granularity', 'week'],
    ['granularity', 'decimal_second'],
    ['granularity', ' day'],
    ['granularity', ''],
    ['granularity', 'ſecond'],
    ['inputTimeFormat', '12H'],
    ['inputTimeFormat', '24H'],
    ['inputTimeFormat', 'H12'],
    ['inputTimeFormat', '12'],
    ['inputTimeFormat', '12h '],
    ['inputTimeFormat', 'am/pm'],
    ['inputTimeFormat', ''],
  ])('a %s of "%s" is refused', (key: string, spelling: string) => {
    expect(() => readBack(form, key as Key, spelling, asChild, source)).toThrow(`${KEYS[key as Key].refusal} "${spelling}"; it is one of `);
  });

  test.each([
    ['granularity', 42, '42'],
    ['granularity', true, 'true'],
    ['granularity', ['day'], '["day"]'],
    ['granularity', { day: 'day' }, '{"day":"day"}'],
    ['inputTimeFormat', 12, '12'],
    ['inputTimeFormat', ['12h'], '["12h"]'],
  ])('a %s of %j, which is not a string, is refused', (key: string, value: unknown, shown: string) => {
    expect(() => readBack(form, key as Key, value, asChild, source)).toThrow(`${KEYS[key as Key].refusal} ${shown}; it is one of `);
  });

  test('a granularity that is not stated is refused, as in Java', () => {
    expect(() => readBack(form, 'granularity', undefined, asChild, source)).toThrow(
      form === 'json' ? MISSING : `Missing required key at ${asChild ? '/children/C' : ''}/granularity.`,
    );
  });
});

// In YAML a null is refused wherever it stands, before the field is read.
describe.each(PATHS.filter(([form]) => form === 'json'))('read as %s (as a child: %s, from a %s)', (form, asChild, source) => {
  test('a granularity of null is refused, as in Java', () => {
    expect(() => readBack(form, 'granularity', null, asChild, source)).toThrow(MISSING);
  });
});

describe('an input time format that is not stated', () => {
  test('is no value, from JSON and from YAML, as in Java', () => {
    const field = temporal();
    const json = plain(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field));
    delete (json._ui as Record<string, unknown>).inputTimeFormat;
    expect(valueOf('inputTimeFormat', JsonTemplateFieldReader.getStrict().readFromObject(json).field)).toBeNull();
    const yaml = CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field);
    const read = YamlTemplateFieldReader.getStrict().readFromString(yaml.replace(/^inputTimeFormat: .*\n/m, '')).field;
    expect(valueOf('inputTimeFormat', read)).toBeNull();
  });

  test('a JSON input time format of null is no value, as in Java', () => {
    const field = temporal();
    const json = plain(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field));
    (json._ui as Record<string, unknown>).inputTimeFormat = null;
    expect(valueOf('inputTimeFormat', JsonTemplateFieldReader.getStrict().readFromObject(json).field)).toBeNull();
  });
});

test('the February 2024 JSON reader refuses an unknown spelling and a missing granularity too', () => {
  const field = temporal();
  const json = plain(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field));
  (json._ui as Record<string, unknown>).temporalGranularity = 'Second';
  expect(() => JsonTemplateFieldReader.getFebruary2024().readFromObject(json)).toThrow(
    'Invalid granularity "Second"; it is one of year, month, day, hour, minute, second, decimalSecond',
  );
  (json._ui as Record<string, unknown>).temporalGranularity = 'second';
  (json._ui as Record<string, unknown>).inputTimeFormat = '12 h';
  expect(() => JsonTemplateFieldReader.getFebruary2024().readFromObject(json)).toThrow(
    'Invalid input time format "12 h"; it is one of 24h, 12h',
  );
  (json._ui as Record<string, unknown>).inputTimeFormat = '12h';
  delete (json._ui as Record<string, unknown>).temporalGranularity;
  expect(() => JsonTemplateFieldReader.getFebruary2024().readFromObject(json)).toThrow(MISSING);
});
