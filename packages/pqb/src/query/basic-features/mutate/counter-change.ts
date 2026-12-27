const counterChangeKey = Symbol.for('orchid-orm.counterChange');

/**
 * Value of a column to update that is set by `increment` or `decrement`.
 *
 * Its `op` is inserted into SQL as is, so it's marked by a symbol, which parsed JSON can't have.
 * The symbol is registered, because an app can load two copies of the library, such as the ESM and the CommonJS build.
 */
export interface CounterChange {
  [counterChangeKey]: true;
  op: '+' | '-';
  arg: unknown;
}

export const createCounterChange = (
  op: CounterChange['op'],
  arg: unknown,
): CounterChange => ({ [counterChangeKey]: true, op, arg });

export const isCounterChange = (value: unknown): value is CounterChange =>
  !!value && typeof value === 'object' && counterChangeKey in value;
