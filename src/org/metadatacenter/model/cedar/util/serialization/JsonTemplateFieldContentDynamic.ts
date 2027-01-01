import { ReaderUtil } from '../../../../io/reader/ReaderUtil';
import { JsonNode } from '../../types/basic-types/JsonNode';
import { JsonSchema } from '../../constants/JsonSchema';
import { CedarModel } from '../../constants/CedarModel';
import { TermProvenancePolicy } from '../../../../policy/TermProvenancePolicy';

export class JsonTemplateFieldContentDynamic {
  public static CONTEXT_VERBATIM: JsonNode = {
    xsd: 'http://www.w3.org/2001/XMLSchema#',
    pav: 'http://purl.org/pav/',
    bibo: 'http://purl.org/ontology/bibo/',
    oslc: 'http://open-services.net/ns/core#',
    schema: 'http://schema.org/',
    skos: 'http://www.w3.org/2004/02/skos/core#',
    'schema:name': {
      '@type': 'xsd:string',
    },
    'schema:description': {
      '@type': 'xsd:string',
    },
    'skos:prefLabel': {
      '@type': 'xsd:string',
    },
    'skos:altLabel': {
      '@type': 'xsd:string',
    },
    'pav:createdOn': {
      '@type': 'xsd:dateTime',
    },
    'pav:createdBy': {
      '@type': '@id',
    },
    'pav:lastUpdatedOn': {
      '@type': 'xsd:dateTime',
    },
    'oslc:modifiedBy': {
      '@type': '@id',
    },
  };

  public static PROPERTIES_VERBATIM_LITERAL: JsonNode = {
    '@type': {
      type: 'string',
      format: 'uri',
    },
    'rdfs:label': {
      type: ['string', 'null'],
    },
    '@value': {
      type: ['string', 'null'],
    },
    '@language': {
      type: ['string', 'null'],
      minLength: 1,
    },
  };

  public static PROPERTIES_VERBATIM_IRI: JsonNode = {
    '@type': {
      type: 'string',
      format: 'uri',
    },
    '@id': {
      type: 'string',
      format: 'uri',
    },
    'rdfs:label': {
      type: ['string', 'null'],
    },
    'skos:notation': {
      type: ['string', 'null'],
    },
  };

  // This content goes into the container additionalProperties in case of an attribute-value field
  public static ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_OUTSIDE: JsonNode = {
    type: 'object',
    properties: {
      '@value': {
        type: ['string', 'null'],
      },
      '@type': {
        type: 'string',
        format: 'uri',
      },
    },
    required: ['@value'],
    additionalProperties: false,
  };

  public static ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_INSIDE: JsonNode = {
    type: 'string',
    format: 'uri',
  };

  public static PROPERTIES_VERBATIM_LITERAL_NO_AT_LANGUAGE: JsonNode;
  public static PROPERTIES_VERBATIM_IRI_NO_SKOS_NOTATION: JsonNode;
  public static CONTEXT_VERBATIM_NO_BIBO: JsonNode;

  public static createContext(): JsonNode {
    return {
      xsd: 'http://www.w3.org/2001/XMLSchema#',
      pav: 'http://purl.org/pav/',
      bibo: 'http://purl.org/ontology/bibo/',
      oslc: 'http://open-services.net/ns/core#',
      schema: 'http://schema.org/',
      skos: 'http://www.w3.org/2004/02/skos/core#',
      'schema:name': { '@type': 'xsd:string' },
      'schema:description': { '@type': 'xsd:string' },
      'skos:prefLabel': { '@type': 'xsd:string' },
      'skos:altLabel': { '@type': 'xsd:string' },
      'pav:createdOn': { '@type': 'xsd:dateTime' },
      'pav:createdBy': { '@type': '@id' },
      'pav:lastUpdatedOn': { '@type': 'xsd:dateTime' },
      'oslc:modifiedBy': { '@type': '@id' },
    };
  }

  public static createPropertiesLiteral(includeAtLanguage: boolean = true): JsonNode {
    const properties: JsonNode = {
      '@type': { type: 'string', format: 'uri' },
      'rdfs:label': { type: ['string', 'null'] },
      '@value': { type: ['string', 'null'] },
    };
    if (includeAtLanguage) {
      properties['@language'] = { type: ['string', 'null'], minLength: 1 };
    }
    return properties;
  }

  /**
   * The value schema of a Boolean field: a typed literal whose value is true, false or null. It declares
   * no label or language, so a closed schema refuses either on a Boolean answer.
   */
  public static createPropertiesBoolean(): JsonNode {
    return {
      '@type': { type: 'string', format: 'uri' },
      '@value': { type: ['boolean', 'null'] },
    };
  }

  /**
   * The value schema of an IRI-valued field. A newly rendered field declares `skos:notation` and then the
   * three optional vocabulary provenance keys a value may carry beside its `@id`, as the Java renderer
   * declares them. The February 2024 form, which predates both, declares neither.
   */
  public static createPropertiesIri(includeSkosNotation: boolean = true, includeProvenance: boolean = includeSkosNotation): JsonNode {
    const properties: JsonNode = {
      '@type': { type: 'string', format: 'uri' },
      '@id': { type: 'string', format: 'uri' },
      'rdfs:label': { type: ['string', 'null'] },
    };
    if (includeSkosNotation) {
      properties['skos:notation'] = { type: ['string', 'null'] };
    }
    if (includeProvenance) {
      Object.assign(properties, TermProvenancePolicy.declarations());
    }
    return properties;
  }

  public static createAdditionalPropertiesAttributeValueOutside(): JsonNode {
    return {
      type: 'object',
      properties: {
        '@value': { type: ['string', 'null'] },
        '@type': { type: 'string', format: 'uri' },
      },
      required: ['@value'],
      additionalProperties: false,
    };
  }

  public static createAdditionalPropertiesAttributeValueInside(): JsonNode {
    return {
      type: 'string',
      format: 'uri',
    };
  }

  static {
    ReaderUtil.deepFreeze(this.CONTEXT_VERBATIM);
    ReaderUtil.deepFreeze(this.PROPERTIES_VERBATIM_LITERAL);

    this.PROPERTIES_VERBATIM_LITERAL_NO_AT_LANGUAGE = ReaderUtil.deepClone(this.PROPERTIES_VERBATIM_LITERAL);
    ReaderUtil.deleteNodeKey(this.PROPERTIES_VERBATIM_LITERAL_NO_AT_LANGUAGE, JsonSchema.atLanguage);
    ReaderUtil.deepFreeze(this.PROPERTIES_VERBATIM_LITERAL_NO_AT_LANGUAGE);

    this.PROPERTIES_VERBATIM_IRI_NO_SKOS_NOTATION = ReaderUtil.deepClone(this.PROPERTIES_VERBATIM_IRI);
    ReaderUtil.deleteNodeKey(this.PROPERTIES_VERBATIM_IRI_NO_SKOS_NOTATION, CedarModel.skosNotation);
    ReaderUtil.deepFreeze(this.PROPERTIES_VERBATIM_IRI_NO_SKOS_NOTATION);

    this.CONTEXT_VERBATIM_NO_BIBO = ReaderUtil.deepClone(this.CONTEXT_VERBATIM);
    ReaderUtil.deleteNodeKey(this.CONTEXT_VERBATIM_NO_BIBO, 'bibo');
    ReaderUtil.deepFreeze(this.CONTEXT_VERBATIM_NO_BIBO);

    ReaderUtil.deepFreeze(this.PROPERTIES_VERBATIM_IRI);
    ReaderUtil.deepFreeze(this.ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_OUTSIDE);
    ReaderUtil.deepFreeze(this.ADDITIONAL_PROPERTIES_VERBATIM_ATTRIBUTE_VALUE_INSIDE);
  }

  /** The `@context` a stated one is compared with. The meta-schema lets a field's leave out `bibo`. */
  static contextFor(stated: JsonNode): JsonNode {
    return ReaderUtil.states(stated, 'bibo') ? this.CONTEXT_VERBATIM : this.CONTEXT_VERBATIM_NO_BIBO;
  }
}
