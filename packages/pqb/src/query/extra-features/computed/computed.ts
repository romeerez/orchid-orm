import {
  IsQuery,
  QueryOrExpression,
  QueryReturnType,
  ReturnsQueryOrExpression,
} from '../../query';
import { Column, UnknownColumn } from '../../../columns';
import { Expression } from '../../expressions/expression';
import {
  EmptyObject,
  FnUnknownToUnknown,
  MaybePromise,
  RecordString,
  RecordUnknown,
} from '../../../utils';
import { RelationsBase } from '../../relations';
import { PickQueryQ, PickQueryShape } from '../../pick-query-types';
import { QueryBatchResult } from '../../basic-features/select/select.utils';
import { QueryExpressions } from '../../expressions/query-expressions';
import { QuerySql } from '../../sql/sql';
import { finalizeNestedHookSelect } from '../hooks/hooks';
import { applyBatchTransforms } from '../data-transform/transform';
import { QueryData } from '../../query-data';
import { ColumnDataSelectSqlProp } from '../select-sql/select-sql';
import { type BrandColumn } from '../../../columns/brand';

export interface ColumnDataComputedProp extends ColumnDataSelectSqlProp {
  // SQL computed-column marker used for virtual/read-only/default-excluded semantics.
  computed?: Expression;
}

export type ComputedColumnsFromOptions<
  Table extends string | undefined,
  Shape,
  Options,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
> = Options extends { computed: (...args: any) => infer R }
  ? {
      [K in (keyof Shape | keyof R) & string]: K extends keyof Shape
        ? Shape[K]
        : K extends keyof R
          ? BrandColumn<ComputedColumnValue<R[K]>, `${Table}.${K & string}`>
          : never;
    }
  : Shape;

type ComputedColumnValue<T> = T extends
  | {
      result: {
        value: infer Value extends Column.Pick.QueryColumn;
      };
    }
  | (() => {
      result: {
        value: infer Value extends Column.Pick.QueryColumn;
      };
    })
  ? Value
  : never;

export interface ComputedOptionsConfig {
  [K: string]: QueryOrExpression<unknown> | ReturnsQueryOrExpression<unknown>;
}

export type ComputedOptionsFactory<
  ColumnTypes,
  Shape extends Column.QueryColumns,
> = (t: ComputedMethods<ColumnTypes, Shape>) => ComputedOptionsConfig;

export interface RuntimeComputedQueryColumn<OutputType>
  extends Column.Pick.QueryColumn {
  dataType: 'runtimeComputed';
  __type: never;
  __outputType: OutputType;
  __queryType: undefined;
  operators: { cannotQueryRuntimeComputed: never };
}

export interface ComputedMethods<
  ColumnTypes,
  Shape extends Column.QueryColumns,
> extends QueryComputedArg<ColumnTypes, Shape> {
  computeAtRuntime<Deps extends keyof Shape, OutputType>(
    dependsOn: Deps[],
    fn: (record: {
      [K in keyof Shape & Deps]: Shape[K]['__outputType'];
    }) => OutputType,
  ): { result: { value: RuntimeComputedQueryColumn<OutputType> } };

  computeBatchAtRuntime<Deps extends keyof Shape, OutputType>(
    dependsOn: Deps[],
    fn: (
      record: {
        [K in keyof Shape & Deps]: Shape[K]['__outputType'];
      }[],
    ) => MaybePromise<OutputType[]>,
  ): { result: { value: RuntimeComputedQueryColumn<OutputType> } };
}

export class ComputedColumn {
  constructor(
    public kind: 'one' | 'many',
    public deps: string[],
    public fn: FnUnknownToUnknown,
  ) {}
}

export interface ComputedColumns {
  [K: string]: ComputedColumn;
}

const computeAtRuntime = (deps: string[], fn: () => void) =>
  new ComputedColumn('one', deps, fn);
const computeBatchAtRuntime = (deps: string[], fn: () => void) =>
  new ComputedColumn('many', deps, fn);

export interface QueryComputedArg<
  ColumnTypes,
  Shape extends Column.QueryColumns,
>
  extends QueryExpressions, QuerySql<ColumnTypes> {
  shape: Shape;
  columnTypes: ColumnTypes;
  windows: EmptyObject;
  relations: RelationsBase;
  result: EmptyObject;
  __selectable: {
    [K in keyof Shape]: { as: string; column: Column.Pick.QueryColumn };
  };
}

export const applyComputedColumns = (
  q: IsQuery,
  fn: ComputedOptionsFactory<never, never>,
) => {
  (q as unknown as RecordUnknown).computeAtRuntime = computeAtRuntime;
  (q as unknown as RecordUnknown).computeBatchAtRuntime = computeBatchAtRuntime;

  const computed = fn(q as never);
  for (const key in computed) {
    let item = computed[key];
    if (typeof item === 'function') item = item.call(computed);

    item = Object.create(item);

    if (item instanceof ComputedColumn) {
      (q as unknown as PickQueryQ).q.runtimeComputeds = {
        ...(q as unknown as PickQueryQ).q.runtimeComputeds,
        [key]: item,
      };
    } else {
      let col = (item as QueryOrExpression<unknown>).result.value as
        | Column
        | undefined;
      if (!col) {
        (item as QueryOrExpression<unknown>).result = {
          value: (col = Object.create(UnknownColumn.instance) as Column),
        };
        col.data = { ...col.data };
      }

      ((q as unknown as PickQueryShape).shape as Column.QueryColumns)[key] =
        col;

      const { data } = col;
      data.computed = item as Expression;
      data.selectSql = item as Expression;
      data.explicitSelect = true;
      data.readOnly = true;

      const parse = col._parse;
      if (parse) {
        ((q as unknown as PickQueryQ).q.defaultParsers ??= {})[key] = parse;
      }
    }
  }

  (q as unknown as RecordUnknown).computeAtRuntime = (
    q as unknown as RecordUnknown
  ).computeBatchAtRuntime = undefined;
};

export const processComputedResult = (
  query: QueryData,
  result: unknown,
  renames: Map<string, string> | undefined,
) => {
  let promises: Promise<void>[] | undefined;

  for (const computedKey in query.selectedComputeds) {
    const computed = query.selectedComputeds[computedKey];
    // keep the column with the same name for hooks and other computed columns
    const key = renames?.get(computedKey) ?? computedKey;
    if (computed.kind === 'one') {
      for (const record of result as RecordUnknown[]) {
        record[key] = computed.fn(record);
      }
    } else {
      const res = computed.fn(result);
      if (Array.isArray(res)) {
        saveBatchComputed(key, result, res, undefined, computedKey);
      } else {
        (promises ??= []).push(
          (res as Promise<unknown[]>).then((res) =>
            saveBatchComputed(key, result, res, undefined, computedKey),
          ),
        );
      }
    }
  }

  if (!promises) return;
  return Promise.all(promises);
};

export const processComputedBatches = (
  query: QueryData,
  batches: QueryBatchResult[],
  originalReturnType: QueryReturnType,
  returnType: QueryReturnType,
  tempColumns: Set<string> | undefined,
  renames: RecordString | undefined,
  key: string,
) => {
  let promises: Promise<void>[] | undefined;

  const plainValue =
    originalReturnType === 'value' || originalReturnType === 'valueOrThrow';

  for (const computedKey in query.selectedComputeds) {
    const setAsKey = plainValue ? key : computedKey;

    const computed = query.selectedComputeds[computedKey];
    if (computed.kind === 'one') {
      for (const { data } of batches) {
        for (const record of data) {
          if (record) {
            record[setAsKey] = computed.fn(record);
          }
        }
      }
    } else {
      for (const { data } of batches) {
        let present;
        let blanks: Set<number> | undefined;
        if (!returnType || returnType === 'all') {
          present = data;
        } else {
          present = [];
          blanks = new Set<number>();
          for (let i = 0; i < data.length; i++) {
            if (data[i]) {
              present.push(data[i]);
            } else {
              blanks.add(i);
            }
          }
        }

        const res = computed.fn(present);
        if (Array.isArray(res)) {
          saveBatchComputed(setAsKey, data, res, blanks);
        } else {
          (promises ??= []).push(
            (res as Promise<unknown[]>).then((res) =>
              saveBatchComputed(setAsKey, data, res, blanks),
            ),
          );
        }
      }
    }
  }

  if (!promises) return;

  return Promise.all(promises).then(() => {
    finalizeNestedHookSelect(
      batches,
      originalReturnType,
      tempColumns,
      renames,
      key,
    );

    applyBatchTransforms(query, batches);
  });
};

const saveBatchComputed = (
  key: string,
  result: unknown,
  res: unknown[],
  blanks?: Set<number>,
  computedKey = key,
) => {
  const len = (result as unknown[]).length;
  const actual = res.length + (blanks?.size || 0);
  if (len !== actual) {
    throw new Error(
      `Incorrect length of batch computed result for column ${computedKey}. Expected ${len}, received ${actual}.`,
    );
  }

  if (blanks) {
    for (let i = 0, r = 0; i < len; i++) {
      if (!blanks.has(i)) {
        (result as RecordUnknown[])[i][key] = res[r++];
      }
    }
  } else {
    for (let i = 0; i < len; i++) {
      (result as RecordUnknown[])[i][key] = res[i];
    }
  }
};
