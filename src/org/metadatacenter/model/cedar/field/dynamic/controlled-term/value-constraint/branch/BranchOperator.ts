/**
 * How a branch constraint selects terms beneath its root.
 *
 * `is-a` admits the root and every descendant. `descendant-of` admits every descendant but not the
 * root. `descendant-leaf` admits only descendants that have no children of their own. A branch that
 * states no operator selects as `is-a` does.
 */
export type BranchOperator = 'is-a' | 'descendant-of' | 'descendant-leaf';

export const BranchOperators = Object.freeze({
  IS_A: 'is-a',
  DESCENDANT_OF: 'descendant-of',
  DESCENDANT_LEAF: 'descendant-leaf',
} as const satisfies Record<string, BranchOperator>);

/** Every operator a branch may state, in the order the documentation lists them. */
export const BRANCH_OPERATORS: ReadonlyArray<BranchOperator> = Object.freeze([
  BranchOperators.IS_A,
  BranchOperators.DESCENDANT_OF,
  BranchOperators.DESCENDANT_LEAF,
]);

/** The operator a branch selects with when it states none. */
export const DEFAULT_BRANCH_OPERATOR: BranchOperator = BranchOperators.IS_A;

export function isBranchOperator(value: unknown): value is BranchOperator {
  return typeof value === 'string' && (BRANCH_OPERATORS as ReadonlyArray<string>).includes(value);
}

/**
 * The operator a document states at `pointer`, or null where it states none. A stated value must be
 * one of the three operators, spelled exactly. Any other value, including null, is refused.
 */
export function readBranchOperator(value: unknown, pointer: string): BranchOperator | null {
  if (value === undefined) {
    return null;
  }
  if (!isBranchOperator(value)) {
    const shown = typeof value === 'string' ? `"${value}"` : JSON.stringify(value);
    throw new Error(`Invalid branch operator ${shown} at ${pointer}. Expected one of ${BRANCH_OPERATORS.join(', ')}.`);
  }
  return value;
}
