import { Column } from './column';
import type { ArrayColumnValue, ArrayData } from './column-types/array';

export interface DbStructureDomainsMap {
  [K: string]: Column;
}

export const setColumnDefaultParse = (
  column: Column.Pick.Data,
  parse: (input: any) => unknown, // eslint-disable-line @typescript-eslint/no-explicit-any
) => {
  column.data.parse = parse;
  (column as Column)._parse = (input: unknown) =>
    input === null ? null : parse(input);
};

export const setColumnParse = (
  column: Column.Pick.Data,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fn: (input: any) => unknown,
  outputSchema?: unknown,
) => {
  const c = Object.create(column);
  c.outputSchema = outputSchema;
  c.data = { ...column.data, parse: fn };

  const { parseNull } = column.data;
  c._parse = parseNull
    ? (input: unknown) => (input === null ? parseNull() : fn(input))
    : (input: unknown) => (input === null ? null : fn(input));

  return c;
};

export const setColumnParseNull = (
  column: Column.Pick.Data,
  //
  fn: () => unknown,
  nullSchema?: unknown,
) => {
  const c = Object.create(column);
  c.nullSchema = nullSchema;
  c.data = { ...column.data, parseNull: fn };

  const { parse } = column.data;
  c._parse = parse
    ? (input: unknown) => (input === null ? fn() : parse(input))
    : (input: unknown) => (input === null ? fn() : input);

  return c;
};

export const setColumnDefaultEncode = (
  column: Column.Pick.Data,
  fn: (input: any) => unknown, // eslint-disable-line @typescript-eslint/no-explicit-any
) => {
  column.data.encode = fn;
};

export const setColumnEncode = (
  column: Column.Pick.Data,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fn: (input: any) => unknown,
  inputSchema?: unknown,
) => {
  const c = Object.create(column);
  c.inputSchema = inputSchema;
  c.data = { ...column.data, encode: fn };
  return c;
};

/**
 * Returns the SQL type name for casting a value to the type of the column.
 *
 * Omits modifiers, such as the length in `varchar(5)`: an explicit cast to a
 * type with modifiers can silently truncate or round the value.
 */
export const getColumnCastType = (column: Column): string => {
  const { dataType } = column;

  if (dataType === 'array') {
    const data = column.data as ArrayData<ArrayColumnValue>;
    const item = data.item as Column;

    // Without quotes, `bit` means `bit(1)`, and the cast truncates each item to one bit.
    const type = item.dataType === 'bit' ? '"bit"' : getColumnCastType(item);

    return type + '[]'.repeat(data.arrayDims);
  }

  return dataType === 'enum' ? column.toSQL() : dataType;
};
