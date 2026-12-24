/**
 * The digits of Java's Double.toString, expanded like BigDecimal.stripTrailingZeros().toPlainString().
 *
 * Since JDK 19, Java and ECMAScript both write the shortest decimal that reads back as the same
 * double, and the closest one when several are that short. They differ in one case. When a single
 * digit is enough, Java writes the closest decimal of up to two digits, so the smallest double is
 * 4.9E-324 in Java and 5e-324 here. Keep the Java-generated fixtures when modifying this.
 */
export function javaPlainDecimal(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError('Expected a finite number');
  if (value === 0) return '0';
  if (Number.isSafeInteger(value)) return String(value);
  const sign = value < 0 ? '-' : '';
  const x = Math.abs(value);
  const twoDigits = x.toExponential(1);
  const [coefficient, exponent] = (Number(twoDigits) === x ? twoDigits : x.toExponential()).split('e');
  const digits = coefficient.replace('.', '').replace(/0+$/, '');
  const point = Number(exponent) + 1;
  if (point <= 0) return sign + '0.' + '0'.repeat(-point) + digits;
  if (point >= digits.length) return sign + digits + '0'.repeat(point - digits.length);
  return sign + digits.slice(0, point) + '.' + digits.slice(point);
}
