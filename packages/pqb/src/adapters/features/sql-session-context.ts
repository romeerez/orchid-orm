import { type IsQuery } from '../../query';
import { NestedSqlSessionError } from '../../query/errors';
import { type PickQueryQ } from '../../query/pick-query-types';
import { type QueryResult } from '../adapter';
import { quoteIdentifier } from '../../utils';
import { escapeString } from '../../quote';

export interface SqlSessionState {
  /**
   * Postgres role for SQL session context.
   *
   * `$withOptions` applies it around query execution; transaction options apply
   * it with transaction-local semantics.
   */
  role?: string;
  /**
   * Postgres custom settings for SQL session context.
   *
   * `$withOptions` applies them around query execution; transaction options
   * apply them with transaction-local semantics.
   */
  setConfig?: Record<string, string | number | boolean>;
}

/**
 * Role and config of `withOptions` or a nested transaction, with those of the nested transactions around it.
 */
export interface SqlSessionScope extends SqlSessionState {
  /**
   * Role and config of nested transactions, applied around each query before those of this scope.
   */
  nestedSqlSession?: SqlSessionScope;
}

export interface SqlSessionContextSetupResult {
  roleSetupSql?: string;
  configSetupSql?: string;
  captureRoleSql?: string;
  captureConfigSql?: string;
  captureConfigValues?: string[];
}

export interface SqlSessionContextQueryFn {
  (sql: string, values?: unknown[]): Promise<QueryResult>;
}

interface CapturedSessionState {
  previousRole?: string;
  previousConfigs?: Record<string, string | null>;
}

const hasSqlSessionContextOptions = (options: SqlSessionState): boolean => {
  return options.role !== undefined || options.setConfig !== undefined;
};

const hasActiveSqlSessionContext = (
  state: SqlSessionState | undefined,
): boolean => {
  if (!state) return false;
  return state.role !== undefined || state.setConfig !== undefined;
};

const buildConfigRestoreExpression = (
  key: string,
  value: string | null | undefined,
): string => {
  const escapedKey = key.replace(/'/g, "''");
  if (value === null || value === undefined) {
    value = '';
  }
  return `set_config('${escapedKey}', '${value.replace(/'/g, "''")}', false) as "${key}"`;
};

export const sqlSessionContextSetStorageOptions = (
  query: PickQueryQ,
  state: SqlSessionState | undefined,
  options: SqlSessionState,
  result: SqlSessionState,
): void => {
  if (
    hasSqlSessionContextOptions(options) &&
    hasActiveSqlSessionContext(state)
  ) {
    throw new NestedSqlSessionError(query as unknown as IsQuery);
  }

  if (options.role !== undefined) {
    result.role = options.role;
  }

  if (options.setConfig) {
    result.setConfig = options.setConfig;
  }
};

export const sqlSessionContextMergeStorageState = (
  state: SqlSessionState | undefined,
  options: SqlSessionState | undefined,
): SqlSessionState | undefined => {
  if (!options) return state;

  return {
    role: options.role ?? state?.role,
    setConfig: options.setConfig ?? state?.setConfig,
  };
};

/**
 * Returns the role and config to apply around a query: those of `withOptions` over those of nested transactions.
 */
export const sqlSessionContextGetStateFromAsyncState = (
  state: SqlSessionScope | undefined,
): SqlSessionScope | undefined => {
  return state?.role || state?.setConfig ? state : state?.nestedSqlSession;
};

export const sqlSessionContextComputeSetup = (
  desired: SqlSessionState | undefined,
): SqlSessionContextSetupResult | undefined => {
  if (!desired) return undefined;

  const role = desired.role;
  const hasRole = role !== undefined;
  const { setConfig } = desired;
  const configKeys = setConfig && Object.keys(setConfig);
  const hasConfig = configKeys && configKeys.length > 0;

  if (!hasRole && !hasConfig) return undefined;

  const result: SqlSessionContextSetupResult = {};

  if (hasRole) {
    result.roleSetupSql = `SET ROLE ${quoteIdentifier(role)}`;
    result.captureRoleSql = 'SELECT current_user';
  }

  if (hasConfig && setConfig) {
    result.captureConfigValues = configKeys;
    const captureColumns = configKeys
      .map((key, i) => `current_setting($${i + 1}, true) as "${key}"`)
      .join(', ');
    result.captureConfigSql = `SELECT ${captureColumns}`;

    const setColumns = configKeys
      .map((key) => {
        const value = setConfig[key];
        return `set_config('${key.replace(/'/g, "''")}', '${typeof value === 'string' ? value.replace(/'/g, "''") : value}', false) as "${key}"`;
      })
      .join(', ');
    result.configSetupSql = `SELECT ${setColumns}`;
  }

  return result;
};

export const sqlSessionContextBuildConfigRestoreBatchSql = (
  configs: Record<string, string | null | undefined>,
): string | undefined => {
  const keys = Object.keys(configs);
  if (keys.length === 0) return undefined;

  const expressions = keys
    .map((key) => buildConfigRestoreExpression(key, configs[key]))
    .join(', ');
  return `SELECT ${expressions}`;
};

export const sqlSessionContextHasState = (
  state: SqlSessionScope | undefined,
): boolean => {
  if (!state) return false;
  return (
    state.role !== undefined ||
    (state.setConfig !== undefined &&
      Object.keys(state.setConfig).length > 0) ||
    sqlSessionContextHasState(state.nestedSqlSession)
  );
};

export const sqlSessionContextExecute = async <T extends QueryResult>(
  query: SqlSessionContextQueryFn,
  setup: SqlSessionContextSetupResult | undefined,
  mainQuery: () => Promise<T>,
): Promise<T> => {
  if (!setup) {
    return mainQuery();
  }

  const captured: CapturedSessionState = {};
  const {
    captureRoleSql,
    roleSetupSql,
    captureConfigSql,
    captureConfigValues,
    configSetupSql,
  } = setup;

  const setupPromises: Promise<unknown>[] = [];

  if (captureRoleSql) {
    setupPromises.push(
      query(captureRoleSql).then((res) => {
        captured.previousRole = (res.rows[0] as unknown[])?.[0] as string;
      }),
    );
    setupPromises.push(query(roleSetupSql!));
  }

  if (captureConfigSql && captureConfigValues && configSetupSql) {
    captured.previousConfigs = {};
    const previousConfigs = captured.previousConfigs;
    setupPromises.push(
      query(captureConfigSql, captureConfigValues).then((res) => {
        const row = res.rows[0] as unknown[];
        captureConfigValues.forEach((key, i) => {
          previousConfigs[key] = row[i] as string | null;
        });
      }),
    );
    setupPromises.push(query(configSetupSql));
  }

  try {
    await Promise.all(setupPromises);
    return await mainQuery();
  } finally {
    const cleanupPromises: Promise<unknown>[] = [];

    if (roleSetupSql && captured.previousRole !== undefined) {
      cleanupPromises.push(
        query(`SET ROLE ${quoteIdentifier(captured.previousRole)}`),
      );
    }

    if (captured.previousConfigs) {
      const restoreSql = sqlSessionContextBuildConfigRestoreBatchSql(
        captured.previousConfigs,
      );
      if (restoreSql) {
        cleanupPromises.push(query(restoreSql));
      }
    }

    await Promise.all(cleanupPromises);
  }
};

/**
 * Runs a query of a transaction with the given role and config, and restores the previous ones.
 *
 * Queries of a transaction share a connection, so the statements are sent without waiting for each other:
 * otherwise, a parallel query could run between them with a wrong role or config.
 * Postgres keeps the previous values in transaction-local settings, so restoring needs no round trip to read them.
 * The `orchid_orm_internal` prefix of these settings is reserved.
 */
export const sqlSessionContextExecuteInTransaction = async <
  T extends QueryResult,
>(
  query: SqlSessionContextQueryFn,
  sqlSessionState: SqlSessionScope,
  mainQuery: () => Promise<T>,
): Promise<T> => {
  const settings: [name: string, value: unknown][] = [];
  let scope: SqlSessionScope | undefined = sqlSessionState;
  for (; scope; scope = scope.nestedSqlSession) {
    const { role, setConfig } = scope;
    if (setConfig) settings.unshift(...Object.entries(setConfig));
    if (role !== undefined) settings.unshift(['role', role]);
  }
  if (!settings.length) return mainQuery();

  // Restoring goes in the reverse order: a later setting can change the same parameter,
  // and the role set before a parameter may be required to change it.
  let setup = '';
  let restore = '';
  for (let i = 0; i < settings.length; i++) {
    const name = escapeString(settings[i][0]);
    const value = escapeString(`${settings[i][1]}`);
    const saved = `'orchid_orm_internal.saved_${i}'`;
    setup += `SELECT set_config(${saved}, current_setting(${name}, true), true); SELECT set_config(${name}, ${value}, true);`;
    restore = `SELECT set_config(${name}, current_setting(${saved}, true), true);${restore}`;
  }

  const results = await Promise.allSettled([
    query(setup),
    mainQuery(),
    query(restore),
  ]);

  // a failed statement aborts the transaction and fails the following ones, the first error is the cause
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
  }

  return (results[1] as PromiseFulfilledResult<T>).value;
};
