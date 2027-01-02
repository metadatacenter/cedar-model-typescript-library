import { ModelDrafts } from '../../../../../../src';
import {
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  InstanceDataAttributeValueField,
  InstanceDataAttributeValueFieldName,
  InstanceDataContainer,
  InstanceDataStringAtom,
  InstanceValidator,
  JsonNode,
  TemplateInstanceBuilder,
} from '../../../../../../src';

/**
 * An attribute-value field's attributes are named by the person filling the form, and each one
 * becomes a key of the object that holds the field, beside the template's own children. An editor
 * holds them unpacked, as a list of names with each attribute's value beside it, and a reader packs
 * them into the field. Both shapes are judged here, at the root, in an element occurrence and in an
 * entry of a list of occurrences.
 */
const iri = (name: string) => `https://schema.metadatacenter.org/properties/${name.slice(1)}`;
const named = <T extends { withAtId(id: string): T; withSchemaName(name: string): T; withSchemaDescription(description: string): T }>(
  builder: T,
  name: string,
) => builder.withAtId(`https://repo.metadatacenter.org/template-fields/${name}`).withSchemaName(name).withSchemaDescription(name);

const city = named(CedarBuilders.textFieldBuilder(), 'city').build();
const shades = named(CedarBuilders.attributeValueFieldBuilder(), 'shades').build();
const address = CedarBuilders.templateElementBuilder()
  .withAtId('https://repo.metadatacenter.org/template-elements/address')
  .withSchemaName('address')
  .withSchemaDescription('address')
  .addChild(city, city.createDeploymentBuilder('_city').withIri(iri('_city')).build())
  .addChild(shades, shades.createDeploymentBuilder('_shades').withIri(iri('_shades')).build())
  .build();
const note = named(CedarBuilders.textFieldBuilder(), 'note').build();
const extras = named(CedarBuilders.attributeValueFieldBuilder(), 'extras').build();
const heading = named(CedarBuilders.richTextFieldBuilder(), 'heading').build();
const template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/t1')
  .withSchemaName('T')
  .withSchemaDescription('T')
  .addChild(note, note.createDeploymentBuilder('_note').withIri(iri('_note')).build())
  .addChild(extras, extras.createDeploymentBuilder('_extras').withIri(iri('_extras')).build())
  .addChild(heading, heading.createDeploymentBuilder('_heading').build())
  .addChild(address, address.createDeploymentBuilder('_addr').withIri(iri('_addr')).build())
  .addChild(address, address.createDeploymentBuilder('_items').withIri(iri('_items')).withMultiInstance(true).withMinItems(0).build())
  .build();
const stored = (): JsonNode => CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(template);

const unpacked = (container: InstanceDataContainer, field: string, attributes: Record<string, string>) => {
  container.setValue(
    field,
    Object.keys(attributes).map((name) => new InstanceDataAttributeValueFieldName(name)),
  );
  for (const [name, value] of Object.entries(attributes)) {
    container.setValue(name, new InstanceDataStringAtom(value));
    container.setIri(name, `https://example.org/attributes/${name}`);
  }
};

const packed = (field: string, attributes: Record<string, string>) => {
  const group = ModelDrafts.create(() => new InstanceDataAttributeValueField(field));
  for (const [name, value] of Object.entries(attributes)) group.addValue(name, new InstanceDataStringAtom(value));
  return group;
};

const occurrence = (change: (container: InstanceDataContainer) => void = () => {}) => {
  const container = ModelDrafts.create(() => new InstanceDataContainer());
  container.setValue('_city', new InstanceDataStringAtom('Palo Alto'));
  container.setIri('_city', iri('_city'));
  container.setValue('_shades', []);
  change(container);
  return container;
};

/** A complete instance built as an editor builds one, changed as a test needs. */
const instance = (change: (container: InstanceDataContainer) => void = () => {}) => {
  const container = ModelDrafts.create(() => new InstanceDataContainer());
  container.setValue('_note', new InstanceDataStringAtom('a note'));
  container.setValue('_extras', []);
  container.setValue('_addr', occurrence());
  container.setValue('_items', [occurrence()]);
  for (const name of ['_note', '_extras', '_addr', '_items']) container.setIri(name, iri(name));
  change(container);
  return new TemplateInstanceBuilder()
    .withSchemaName('An instance')
    .withSchemaIsBasedOn('https://repo.metadatacenter.org/templates/t1')
    .withDataContainer(container)
    .build();
};

/** Every finding, as its code and the path it points at, judged without and with the stored template. */
const findings = (change: (container: InstanceDataContainer) => void) => {
  const judged = instance(change);
  return [null, stored()].map((template_) =>
    InstanceValidator.validateReport(judged, template, template_).findings.map((finding) => [finding.code, finding.path]),
  );
};

/** Every blueprint error, as its path and what the validator expected there. */
const errors = (change: (container: InstanceDataContainer) => void) =>
  InstanceValidator.validate(instance(change), template)
    .getBlueprintComparisonErrors()
    .map((error) => [error.errorPath.toPointer(), error.expectedValue]);

test('a complete instance holds no attribute and meets its template', () => {
  expect(findings(() => {})).toEqual([[], []]);
});

describe('attributes held unpacked', () => {
  test('are admitted at the root', () => {
    expect(findings((root) => unpacked(root, '_extras', { colour: 'blue', size: 'large' }))).toEqual([[], []]);
  });

  test('are admitted in an element occurrence and in each entry of a list of occurrences', () => {
    const change = (root: InstanceDataContainer) => {
      root.setValue(
        '_addr',
        occurrence((element) => unpacked(element, '_shades', { tone: 'dark' })),
      );
      root.setValue('_items', [occurrence(), occurrence((element) => unpacked(element, '_shades', { hue: 'red' }))]);
    };
    expect(findings(change)).toEqual([[], []]);
  });

  test('are undeclared keys where the list that names them belongs to no attribute-value field', () => {
    const [judged] = findings((root) => unpacked(root, '_note', { colour: 'blue' }));
    expect(judged).toContainEqual(['valueShape', '/colour']);
    expect(judged).toContainEqual(['valueShape', '/_note']);
  });
});

describe("an attribute-value field's value", () => {
  test('may be absent, at the root and in an element occurrence', () => {
    const change = (root: InstanceDataContainer) => {
      root.removeValue('_extras');
      root.setValue(
        '_addr',
        occurrence((element) => element.removeValue('_shades')),
      );
    };
    expect(findings(change)).toEqual([[], []]);
  });

  test('may hold the attributes packed', () => {
    expect(
      findings((root) => {
        root.setIri('colour', 'https://example.org/colour');
        root.setValue('_extras', packed('_extras', { colour: 'blue' }));
      }),
    ).toEqual([[], []]);
  });

  test('is refused where it is no list', () => {
    expect(findings((root) => root.setValue('_extras', new InstanceDataStringAtom('blue')))).toEqual([
      [['valueShape', '/_extras']],
      [['valueShape', '/_extras']],
    ]);
  });

  test('is refused where its list holds anything but names', () => {
    const change = (root: InstanceDataContainer) => {
      root.setIri('colour', 'https://example.org/colour');
      root.setValue('_extras', [new InstanceDataAttributeValueFieldName('colour'), new InstanceDataStringAtom('blue')]);
    };
    expect(findings(change)).toEqual([[['valueShape', '/_extras/1']], [['valueShape', '/_extras/1']]]);
  });
});

describe("an attribute's name", () => {
  test('may not be a sibling child of the same object', () => {
    expect(errors((root) => root.setValue('_extras', packed('_extras', { _note: 'shadow' })))).toEqual([
      ['/_extras/_note', 'a unique, non-reserved attribute-value name'],
      ['/_extras/_note', 'a name different from every template child'],
    ]);
  });

  test('may not be the name of a child the template declares, even one the instance omits', () => {
    expect(errors((root) => root.setValue('_extras', packed('_extras', { _addr: 'shadow' })))).toEqual([
      ['/_extras/_addr', 'a unique, non-reserved attribute-value name'],
      ['/_extras/_addr', 'a name different from every template child'],
    ]);
  });

  test("may not be a static field's name, whose schema admits no property", () => {
    expect(errors((root) => root.setValue('_extras', packed('_extras', { _heading: 'shadow' })))).toEqual([
      ['/_extras/_heading', 'a name different from every template child'],
    ]);
  });

  test('is reported once, where it is, in an element occurrence and in an entry of a list of occurrences', () => {
    const change = (root: InstanceDataContainer) => {
      root.setValue(
        '_addr',
        occurrence((element) => element.setValue('_shades', packed('_shades', { _city: 'shadow' }))),
      );
      root.setValue('_items', [occurrence(), occurrence((element) => element.setValue('_shades', packed('_shades', { _city: 'shadow' })))]);
    };
    expect(errors(change)).toEqual([
      ['/_addr/_shades/_city', 'a unique, non-reserved attribute-value name'],
      ['/_addr/_shades/_city', 'a name different from every template child'],
      ['/_items/1/_shades/_city', 'a unique, non-reserved attribute-value name'],
      ['/_items/1/_shades/_city', 'a name different from every template child'],
    ]);
  });
});

describe("an attribute-value field's own key", () => {
  /** An attribute-value field sits under `children` in YAML, so its key may be a metadata key of its parent. */
  const based = named(CedarBuilders.attributeValueFieldBuilder(), 'isBasedOn').build();
  const element = CedarBuilders.templateElementBuilder()
    .withAtId('https://repo.metadatacenter.org/template-elements/based')
    .withSchemaName('based')
    .withSchemaDescription('based')
    .addChild(based, based.createDeploymentBuilder('isBasedOn').withIri(iri('_isBasedOn')).build())
    .build();
  const withElement = CedarBuilders.templateBuilder()
    .withAtId('https://repo.metadatacenter.org/templates/t2')
    .withSchemaName('T')
    .withSchemaDescription('T')
    .addChild(element, element.createDeploymentBuilder('_based').withIri(iri('_based')).build())
    .addChild(based, based.createDeploymentBuilder('isBasedOn').withIri(iri('_isBasedOn')).build())
    .build();
  const judge = (change: (container: InstanceDataContainer) => void) => {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    change(container);
    const built = new TemplateInstanceBuilder()
      .withSchemaName('An instance')
      .withSchemaIsBasedOn('https://repo.metadatacenter.org/templates/t2')
      .withDataContainer(container)
      .build();
    return InstanceValidator.validate(built, withElement)
      .getBlueprintComparisonErrors()
      .map((error) => [error.errorPath.toPointer(), error.expectedValue]);
  };

  test('may be isBasedOn in an element occurrence', () => {
    const change = (root: InstanceDataContainer) => {
      const occurrence = ModelDrafts.create(() => new InstanceDataContainer());
      occurrence.setValue('isBasedOn', packed('isBasedOn', { colour: 'blue' }));
      occurrence.setIri('isBasedOn', iri('_isBasedOn'));
      root.setValue('_based', occurrence);
      root.setIri('_based', iri('_based'));
      root.setValue('isBasedOn', []);
      root.setIri('isBasedOn', iri('_isBasedOn'));
    };
    expect(judge(change)).toEqual([]);
  });

  test('may be isBasedOn at the root', () => {
    const change = (root: InstanceDataContainer) => {
      const occurrence = ModelDrafts.create(() => new InstanceDataContainer());
      occurrence.setValue('isBasedOn', []);
      occurrence.setIri('isBasedOn', iri('_isBasedOn'));
      root.setValue('_based', occurrence);
      root.setIri('_based', iri('_based'));
      root.setValue('isBasedOn', packed('isBasedOn', { colour: 'blue' }));
      root.setIri('isBasedOn', iri('_isBasedOn'));
    };
    expect(judge(change)).toEqual([]);
  });
});

describe('dynamic answers as stored', () => {
  function document(): Record<string, any> {
    const model = instance((root) => unpacked(root, '_extras', { colour: 'blue' }));
    return JSON.parse(CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(model));
  }

  function accepts(raw: JsonNode): boolean {
    const parsed = CedarReaders.json().getStrict().getTemplateInstanceReader().readFromObject(raw).instance;
    return InstanceValidator.validateReport(parsed, template, stored()).canSave;
  }

  test('requires both the owning group and its sibling answer', () => {
    const raw = document();
    expect(accepts(raw)).toBe(true);
    raw._extras = [];
    expect(accepts(raw)).toBe(false);
    raw._extras = ['colour'];
    delete raw.colour;
    expect(accepts(raw)).toBe(false);
    raw._extras = [];
    expect(accepts(raw)).toBe(false);
  });

  test.each([{}, [], { '@id': 'urn:other' }, { '@value': 'blue', '@type': 'relative' }, { '@value': 'blue', 'rdfs:label': 'Blue' }])(
    'refuses a packed attribute outside the dynamic literal schema %j',
    (answer) => {
      expect(accepts({ ...document(), colour: answer })).toBe(false);
    },
  );

  describe('property IRI requirement on named attributes', () => {
    function nestedDocument(): Record<string, any> {
      const model = instance((root) => {
        unpacked(root, '_extras', { colour: 'blue', emptyRoot: '' });
        root.setValue('emptyRoot', new InstanceDataStringAtom(null));
        root.setValue(
          '_addr',
          occurrence((el) => {
            unpacked(el, '_shades', { tone: 'dark', emptyNested: '' });
            el.setValue('emptyNested', new InstanceDataStringAtom(null));
          }),
        );
        root.setValue('_items', [
          occurrence((el) => {
            unpacked(el, '_shades', { itemPop: 'yes' });
          }),
          occurrence((el) => {
            unpacked(el, '_shades', { itemNull: '' });
            el.setValue('itemNull', new InstanceDataStringAtom(null));
          }),
        ]);
      });
      return JSON.parse(CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(model));
    }

    function reportOf(raw: JsonNode, asWritten = false) {
      // The reading an editor makes, which opens a document whose property IRIs a strict read refuses.
      const parsed = CedarReaders.json()
        .getFebruary2024()
        .getTemplateInstanceReader()
        .readFromObject(raw, undefined as never).instance;
      return InstanceValidator.validateReport(parsed, template, stored(), { asWritten });
    }

    test('accepts null and populated named attributes at root, single nested, and repeated elements when local property IRIs exist', () => {
      const raw = nestedDocument();
      const report = reportOf(raw);
      expect(report.canSave).toBe(true);
      expect(report.findings).toEqual([]);
    });

    test('refuses root null and populated named attributes without local property IRIs on stored/verbatim validation', () => {
      for (const key of ['emptyRoot', 'colour']) {
        const raw = nestedDocument();
        delete raw['@context'][key];
        const report = reportOf(raw);
        expect(report.canSave).toBe(false);
        expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: `/@context/${key}` }));
      }
    });

    test.each(['', 'relative/path', 'https://example.org/a b', 'schema:name'])(
      'refuses malformed local property IRI %j on both null and populated named attributes',
      (badIri) => {
        for (const key of ['emptyRoot', 'colour']) {
          const raw = nestedDocument();
          raw['@context'][key] = badIri;
          const storedReport = reportOf(raw, false);
          expect(storedReport.canSave).toBe(false);
          expect(storedReport.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: `/@context/${key}` }));
          const normalReport = reportOf(raw, true);
          expect(normalReport.canSave).toBe(false);
          expect(normalReport.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: `/@context/${key}` }));
        }
      },
    );

    test('refuses nested single and repeated null and populated attributes missing local property IRIs', () => {
      const raw = nestedDocument();
      delete raw._addr['@context'].emptyNested;
      delete raw._items[0]['@context'].itemPop;
      delete raw._items[1]['@context'].itemNull;

      const report = reportOf(raw);
      expect(report.canSave).toBe(false);
      expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: '/_addr/@context/emptyNested' }));
      expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: '/_items/0/@context/itemPop' }));
      expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: '/_items/1/@context/itemNull' }));
    });

    test('refuses wrong-scope ancestor mapping when nested element lacks its own local property IRI', () => {
      const raw = nestedDocument();
      // Root already maps 'colour' in root @context; add 'colour' to nested single and repeated
      // occurrences without defining 'colour' in their immediate local @context.
      raw._addr._shades.push('colour');
      raw._addr.colour = { '@value': null };
      raw._items[1]._shades.push('colour');
      raw._items[1].colour = { '@value': 'crimson' };

      const report = reportOf(raw);
      expect(report.canSave).toBe(false);
      expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: '/_addr/@context/colour' }));
      expect(report.findings).toContainEqual(expect.objectContaining({ code: 'valueShape', path: '/_items/1/@context/colour' }));
    });

    test('allows missing local property IRIs on ordinary editor save (asWritten: true) because the server mints them', () => {
      const raw = nestedDocument();
      delete raw['@context'].emptyRoot;
      delete raw['@context'].colour;
      delete raw._addr['@context'].emptyNested;
      delete raw._items[1]['@context'].itemNull;

      const report = reportOf(raw, true);
      expect(report.canSave).toBe(true);
    });
  });
});
