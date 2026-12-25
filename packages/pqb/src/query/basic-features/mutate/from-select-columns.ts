import { SelectItem } from '../select/select.sql';

/**
 * Collect output column names of a create-from source select.
 * One `selectAs` object can contribute several columns.
 */
export const collectFromSelectColumns = (
  select: SelectItem[] | undefined,
): Set<string> => {
  const queryColumns = new Set<string>();
  select?.forEach((item) => {
    if (typeof item === 'string') {
      const index = item.indexOf('.');
      queryColumns.add(index === -1 ? item : item.slice(index + 1));
    } else if (item && 'selectAs' in item) {
      for (const column in item.selectAs) {
        queryColumns.add(column);
      }
    }
  });
  return queryColumns;
};
