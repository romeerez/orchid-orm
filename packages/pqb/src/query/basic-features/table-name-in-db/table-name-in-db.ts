import { toSnakeCase } from '../../../utils';
import { PickQueryInternal } from '../../pick-query-types';
import { QuerySchema } from '../schema/schema';

export const getTableNameInDb = (
  table: string | undefined,
  nameInDb: string | undefined,
  snakeCase: boolean | undefined,
): string | undefined =>
  table && (nameInDb || (snakeCase ? toSnakeCase(table) : table));

/** Remembers the name of a table that a CTE with the same name can hide. */
export const addTableName = (
  { internal }: PickQueryInternal,
  nameInDb: string,
  schema?: QuerySchema,
): void => {
  // a schema function can return an empty string
  if (typeof schema !== 'string') {
    (internal.tableNames ??= new Set()).add(nameInDb);
  }
};
