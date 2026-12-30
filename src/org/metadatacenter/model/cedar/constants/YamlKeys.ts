export class YamlKeys {
  static notation: string = 'notation';
  static id: string = 'id';
  static type: string = 'type';
  static name: string = 'name';
  static description: string = 'description';
  static modelVersion: string = 'modelVersion';
  static status: string = 'status';
  static version: string = 'version';

  static language: string = 'language';

  static label: string = 'label';
  static prefLabel: string = 'prefLabel';
  static altLabels: string = 'altLabels';

  static datatype: string = 'datatype';
  static valueRecommendation: string = 'valueRecommendation';

  static required: string = 'required';
  static recommended: string = 'recommended';
  static hidden: string = 'hidden';
  static continuePreviousLine = 'continuePreviousLine';
  static propertyIri: string = 'propertyIri';
  static overrideLabel: string = 'overrideLabel';
  static overrideDescription: string = 'overrideDescription';

  static default: string = 'default';
  static minLength: string = 'minLength';
  static maxLength: string = 'maxLength';
  static regex: string = 'regex';

  static identifier: string = 'identifier';

  static derivedFrom: string = 'derivedFrom';
  static previousVersion: string = 'previousVersion';
  static createdOn: string = 'createdOn';
  static createdBy: string = 'createdBy';
  static modifiedOn: string = 'modifiedOn';
  static modifiedBy: string = 'modifiedBy';
  static isBasedOn: string = 'isBasedOn';

  /** The type an instance of this template or element declares itself to be. */
  static instanceType: string = 'instanceType';

  static annotations: string = 'annotations';
  static value: string = 'value';

  static granularity: string = 'granularity';
  static timezoneEnabled: string = 'timezoneEnabled';
  static coarsestGranularity: string = 'coarsestGranularity';
  static finestGranularity: string = 'finestGranularity';
  static inputTimeFormat: string = 'inputTimeFormat';

  static header: string = 'header';
  static footer: string = 'footer';

  static children: string = 'children';

  static multiple: string = 'multiple';
  static minItems: string = 'minItems';
  static maxItems: string = 'maxItems';

  static content: string = 'content';
  static height: string = 'height';
  static width: string = 'width';

  static key: string = 'key';

  static minValue: string = 'minValue';
  static maxValue: string = 'maxValue';
  static decimalPlaces: string = 'decimalPlaces';
  static unit: string = 'unit';

  static values: string = 'values';
  static exclude: string = 'exclude';
  static of: string = 'of';
  // The self-contained rules of a referenced definition, carried only on a bound field's projection.
  static resolved: string = 'resolved';
  static constraint: string = 'constraint';
  static selected: string = 'selected';

  static actions: string = 'actions';
  static action: string = 'action';

  static configuration: string = 'configuration';

  static Controlled = class {
    // A value-constraint entry names a vocabulary and a term within it, and the two groups of keys say
    // which: `source*` is the vocabulary, `term*` the term or branch. The keys were once a mix of
    // `acronym`, `ontologyName`, `iri` and `valueSetName`, where `iri` identified a different thing in
    // each of the four entry kinds and no key said which vocabulary system served it.
    static sourceSystem: string = 'sourceSystem';
    static sourceAcronym: string = 'sourceAcronym';
    static sourceName: string = 'sourceName';
    static sourceIri: string = 'sourceIri';
    // An ontology's service address, distinct from its canonical identity, which an entry may leave
    // out. The writer states any address the entry has, verbatim. The reader reads an absent key as no
    // address and derives none.
    static sourceServiceUri: string = 'sourceServiceUri';
    static sourceVersion: string = 'sourceVersion';
    static termIri: string = 'termIri';
    static termLabel: string = 'termLabel';
    static termDisplayLabel: string = 'termDisplayLabel';
    static termBaseIri: string = 'termBaseIri';
    static termBaseLabel: string = 'termBaseLabel';
    static termMaxDepth: string = 'termMaxDepth';
    // How a branch selects beneath its root. Absent means `is-a`.
    static operator: string = 'operator';
    // Whether a controlled-term constraint admits inactive (obsolete or retired) terms. Absent means false.
    static includeInactive: string = 'includeInactive';
    static exclusions: string = 'exclusions';
    static termCount: string = 'termCount';

    // The version triple, nested under `sourceVersion`. Absent means the entry resolves against the latest
    // snapshot of its source.
    static versionId: string = 'id';
    static versionEffectiveDate: string = 'effectiveDate';
    static versionDeclaredVersion: string = 'declaredVersion';
    static links: string = 'links';
    static landingPage: string = 'landingPage';
    static icon: string = 'icon';

    static to: string = 'to';
  };
}
