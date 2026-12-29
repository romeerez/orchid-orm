import { QueryInternalColumnNameToKey } from './query-columns/query-columns';
import { RecordUnknown } from '../utils';
import { TableData } from '../tableData';
import {
  DbDomainArgRecord,
  DbExtension,
  GeneratorIgnore,
  Query,
} from './query';
import { Rls } from './extra-features/rls/rls.db';
import { AsyncStateStorage } from './basic-features/storage/storage';
import { DbRole } from './extra-features/roles/roles';
import { Grant } from './extra-features/grants/grants.db';
import { RawSqlBase } from './expressions/raw-sql';

// static query data that is defined only once when the table instance is instantiated
// and doesn't change anymore
export interface QueryInternal<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  SinglePrimaryKey = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  UniqueColumns = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  UniqueColumnNames = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  UniqueColumnTuples = any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  UniqueConstraints = any,
> extends QueryInternalColumnNameToKey {
  runtimeDefaultColumns?: string[];
  asyncStorage: AsyncStateStorage;
  // Store scopes data, used for adding or removing a scope to the query.
  scopes?: RecordUnknown;
  // `camelCase` by default, set to true to map column names to and from `snake_case`
  snakeCase?: boolean;
  // true means ignore, for migration generator
  noPrimaryKey: boolean;
  // table comment, for migration generator
  comment?: string;
  // table-level read-only mode; mutation methods throw when this is true
  readOnly?: boolean;
  // true for materialized view query objects
  materialized?: boolean;
  // Table-like definition opts out of migration DDL generation.
  generatorIgnored?: true;
  // access with `getPrimaryKeys` utility
  primaryKeys?: string[];
  singlePrimaryKey: SinglePrimaryKey;
  uniqueColumns: UniqueColumns;
  uniqueColumnNames: UniqueColumnNames;
  uniqueColumnTuples: UniqueColumnTuples;
  uniqueConstraints: UniqueConstraints;
  // Of the query builder: names of tables and views without a static schema.
  // A CTE with the same name hides such a table.
  tableNames?: Set<string>;
  extensions?: DbExtension[];
  domains?: DbDomainArgRecord;
  generatorIgnore?: GeneratorIgnore;
  roles?: DbRole[];
  rls?: Rls.Options;
  tableRls?: Rls.TableConfig;
  // Table-local grant metadata for migration generation.
  tableGrants?: Grant.TableClassGrant[];
  // View DDL metadata for migration generation.
  viewData?: {
    query?: Query;
    sql?: string | RawSqlBase;
    recursive?: boolean;
    checkOption?: 'LOCAL' | 'CASCADED';
    securityBarrier?: boolean;
    securityInvoker?: boolean;
    withData?: boolean;
  };
  managedRolesSql?: string;
  // Default grantor role for grant metadata.
  defaultGrantedBy?: string;
  // Normalized grant metadata.
  grants?: Grant.InternalPrivilege[];
  // primary keys, indexes, checks and constraints of the table
  tableData: TableData;
  // For customizing `now()` sql
  nowSQL?: string;
  // for select, where, join callbacks: memoize a query extended with relations, so query.relName is a relation query
  callbackArg?: Query;
  selectAllCount: number;
  /**
   * @see DbSharedOptions
   */
  nestedCreateBatchMax: number;
}
