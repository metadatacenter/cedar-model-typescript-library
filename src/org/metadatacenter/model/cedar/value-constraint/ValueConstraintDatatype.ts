import { immutableValue } from '../ModelCopies';
import { TextPolicy } from '../../../policy/TextPolicy';
import { NumberType, NumberTypeValues } from '../types/wrapped-types/NumberType';
import { TemporalType, TemporalTypeValues } from '../types/wrapped-types/TemporalType';
import { YamlValues } from '../constants/YamlValues';

export type ValueConstraintFamily = 'text' | 'numeric' | 'iri' | 'temporal' | 'duration' | 'boolean';

export const ValueConstraintDatatypeValues = {
  DURATION: 'xsd:duration',
  BOOLEAN: 'xsd:boolean',
  STRING: 'xsd:string',
  DECIMAL: NumberTypeValues.DECIMAL,
  INT: NumberTypeValues.INT,
  LONG: NumberTypeValues.LONG,
  BYTE: NumberTypeValues.BYTE,
  SHORT: NumberTypeValues.SHORT,
  FLOAT: NumberTypeValues.FLOAT,
  DOUBLE: NumberTypeValues.DOUBLE,
  IRI: YamlValues.iri,
  DATE: TemporalTypeValues.DATE,
  TIME: TemporalTypeValues.TIME,
  DATETIME: TemporalTypeValues.DATETIME,
} as const;

export type ValueConstraintDatatypeValue = (typeof ValueConstraintDatatypeValues)[keyof typeof ValueConstraintDatatypeValues];

/**
 * Supported datatypes for standalone value constraints:
 * - xsd:duration (duration family)
 * - `xsd:boolean` (Boolean family, datatype only)
 * - `xsd:string` (text family)
 * - `xsd:decimal`, `xsd:int`, `xsd:long`, `xsd:byte`, `xsd:short`, `xsd:float`, `xsd:double` (numeric family)
 * - `iri` (controlled-term family)
 * - `xsd:date`, `xsd:time`, `xsd:dateTime` (temporal family)
 *
 * A temporal datatype is recognized only by its exact spelling. Duration and Boolean datatypes are
 * recognized by their exact compact spelling or their expanded XSD IRI. The other datatypes keep
 * their case-insensitive spelling.
 */
export class ValueConstraintDatatype {
  private readonly value: ValueConstraintDatatypeValue;
  private readonly _family: ValueConstraintFamily;
  private readonly _numberType: NumberType | null;
  private readonly _temporalType: TemporalType | null;

  private constructor(
    value: ValueConstraintDatatypeValue,
    family: ValueConstraintFamily,
    numberType: NumberType | null = null,
    temporalType: TemporalType | null = null,
  ) {
    this.value = value;
    this._family = family;
    this._numberType = numberType;
    this._temporalType = temporalType;
    immutableValue(this);
  }

  public getValue(): ValueConstraintDatatypeValue {
    return this.value;
  }

  public get family(): ValueConstraintFamily {
    return this._family;
  }

  public isText(): boolean {
    return this._family === 'text';
  }

  public isNumeric(): boolean {
    return this._family === 'numeric';
  }

  public isIri(): boolean {
    return this._family === 'iri';
  }

  public static readonly DURATION = new ValueConstraintDatatype(ValueConstraintDatatypeValues.DURATION, 'duration');
  public isDuration(): boolean {
    return this._family === 'duration';
  }
  public static readonly BOOLEAN = new ValueConstraintDatatype(ValueConstraintDatatypeValues.BOOLEAN, 'boolean');
  public isBoolean(): boolean {
    return this._family === 'boolean';
  }
  public isTemporal(): boolean {
    return this._family === 'temporal';
  }

  public toNumberType(): NumberType | null {
    return this._numberType;
  }

  public toTemporalType(): TemporalType | null {
    return this._temporalType;
  }

  public equals(other: unknown): boolean {
    return other instanceof ValueConstraintDatatype && this.value === other.value;
  }

  public toString(): string {
    return this.value;
  }

  public static readonly STRING = new ValueConstraintDatatype(ValueConstraintDatatypeValues.STRING, 'text');
  public static readonly DECIMAL = new ValueConstraintDatatype(ValueConstraintDatatypeValues.DECIMAL, 'numeric', NumberType.DECIMAL);
  public static readonly INT = new ValueConstraintDatatype(ValueConstraintDatatypeValues.INT, 'numeric', NumberType.INT);
  public static readonly LONG = new ValueConstraintDatatype(ValueConstraintDatatypeValues.LONG, 'numeric', NumberType.LONG);
  public static readonly BYTE = new ValueConstraintDatatype(ValueConstraintDatatypeValues.BYTE, 'numeric', NumberType.BYTE);
  public static readonly SHORT = new ValueConstraintDatatype(ValueConstraintDatatypeValues.SHORT, 'numeric', NumberType.SHORT);
  public static readonly FLOAT = new ValueConstraintDatatype(ValueConstraintDatatypeValues.FLOAT, 'numeric', NumberType.FLOAT);
  public static readonly DOUBLE = new ValueConstraintDatatype(ValueConstraintDatatypeValues.DOUBLE, 'numeric', NumberType.DOUBLE);
  public static readonly IRI = new ValueConstraintDatatype(ValueConstraintDatatypeValues.IRI, 'iri');
  public static readonly DATE = new ValueConstraintDatatype(ValueConstraintDatatypeValues.DATE, 'temporal', null, TemporalType.DATE);
  public static readonly TIME = new ValueConstraintDatatype(ValueConstraintDatatypeValues.TIME, 'temporal', null, TemporalType.TIME);
  public static readonly DATETIME = new ValueConstraintDatatype(
    ValueConstraintDatatypeValues.DATETIME,
    'temporal',
    null,
    TemporalType.DATETIME,
  );

  public static values(): ValueConstraintDatatype[] {
    return [
      ValueConstraintDatatype.STRING,
      ValueConstraintDatatype.DECIMAL,
      ValueConstraintDatatype.INT,
      ValueConstraintDatatype.LONG,
      ValueConstraintDatatype.BYTE,
      ValueConstraintDatatype.SHORT,
      ValueConstraintDatatype.FLOAT,
      ValueConstraintDatatype.DOUBLE,
      ValueConstraintDatatype.IRI,
      ValueConstraintDatatype.DATE,
      ValueConstraintDatatype.TIME,
      ValueConstraintDatatype.DATETIME,
      ValueConstraintDatatype.DURATION,
      ValueConstraintDatatype.BOOLEAN,
    ];
  }

  public static fromNumberType(numberType: NumberType): ValueConstraintDatatype {
    const match = ValueConstraintDatatype.values().find((dt) => dt._numberType === numberType);
    if (match === undefined) {
      throw new Error(`Unsupported numeric datatype "${String(numberType.getValue())}" for value constraint.`);
    }
    return match;
  }

  public static fromTemporalType(temporalType: TemporalType): ValueConstraintDatatype {
    const match = ValueConstraintDatatype.values().find((dt) => dt._temporalType !== null && dt._temporalType === temporalType);
    if (match === undefined) {
      throw new Error(`Unsupported temporal datatype "${String(temporalType.getValue())}" for value constraint.`);
    }
    return match;
  }

  public static forValue(raw: unknown, location: string = 'datatype'): ValueConstraintDatatype {
    if (typeof raw !== 'string' || raw === '') {
      throw new Error(`Missing or invalid value constraint datatype at "${location}".`);
    }
    if (raw === 'xsd:duration' || raw === 'http://www.w3.org/2001/XMLSchema#duration') return this.DURATION;
    if (raw === 'xsd:boolean' || raw === 'http://www.w3.org/2001/XMLSchema#boolean') return this.BOOLEAN;
    const exact = ValueConstraintDatatype.values().find((dt) => dt.isTemporal() && dt.value === raw);
    const match =
      exact ??
      ValueConstraintDatatype.values().find(
        (dt) => !dt.isTemporal() && !dt.isDuration() && !dt.isBoolean() && TextPolicy.equalsIgnoreCase(dt.value, raw),
      );
    if (match === undefined) {
      throw new Error(`Unsupported value constraint datatype "${raw}" at "${location}".`);
    }
    return match;
  }
}
