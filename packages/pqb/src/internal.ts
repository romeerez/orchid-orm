// Internal exports for use by other first-party packages (orm, rake-db, schemaConfigs, test-factory)
// These are NOT part of the public API and may change without notice.

// Utils
export {
  applyMixins,
  deepCompare,
  emptyArray,
  emptyObject,
  getCallerFilePath,
  getFreeAlias,
  getFreeSetAlias,
  getImportPath,
  getStackTrace,
  noop,
  omit,
  objectHasValues,
  pathToLog,
  pick,
  pluralize,
  returnArg,
  setFreeAlias,
  singleQuote,
  toArray,
  toCamelCase,
  toPascalCase,
  toSnakeCase,
  quoteIdentifier,
  type EmptyObject,
  type EmptyTuple,
  type MaybeArray,
  type MaybePromise,
  type RecordKeyTrue,
  type RecordOptionalString,
  type RecordString,
  type RecordStringOrNumber,
  type RecordUnknown,
  type ShallowSimplify,
  type PickQueryInputType,
  type SqlFn,
  type Timestamps,
  type DecimalColumnData,
  type NumberColumnData,
  type ArrayData,
  type DateColumnData,
  type SerialColumnData,
  type OperatorsArray,
  type OperatorsJson,
  type OperatorsOrdinalText,
  type Ord,
  type ExpressionData,
  type ToSQLCtx,
  type ToSqlValues,
  type OperatorsText,
  type SelectSqlColumn,
  type StaticSQLArgs,
  type ColumnRefExpression,
  type BrandColumn,
  type BrandColumnsShape,
} from './index';

// TableData - table configuration and metadata
export {
  parseTableData,
  parseTableDataInput,
  tableDataMethods,
  type NonUniqDataItem,
  type TableData,
  type TableDataFn,
  type TableDataInput,
  type TableDataItem,
  type TableDataItemsUniqueColumnTuples,
  type TableDataItemsUniqueColumns,
  type TableDataItemsUniqueConstraints,
  type TableDataMethods,
  type UniqueTableDataItem,
} from './index';

// Column schema configuration
export {
  defaultSchemaConfig,
  internalSchemaConfig,
  getColumnTypes,
  makeColumnTypes,
  setColumnData,
  setColumnEncode,
  setColumnParse,
  setColumnParseNull,
  setDataValue,
  makeColumnNullable,
  Column,
  getDateAsNumberFn,
  getDateAsDateFn,
  type ColumnSchemaConfig,
  type SchemaConfigFnWithOptions,
  type ColumnSchemaGetterColumns,
  type ColumnSchemaGetterTableClass,
  type ColumnTypeSchemaArg,
  type DefaultColumnTypes,
  type DefaultSchemaConfig,
  type DateColumnInput,
} from './index';

export {
  getForeignKeyTableInstance,
  getForeignKeyTableNameInDb,
} from './columns/column';

// Operators
export { Operators, type OperatorsDate, type OperatorsNumber } from './index';

// Column data types and utilities
export { type StringData, type BaseNumberData } from './index';

// Columns shape
export { type ColumnsShape } from './index';

// Hooks - AfterHook type and QueryHooks class
export { QueryHooks, QueryHookUtils, type AfterHook } from './index';

// Select utils
export { getShapeFromSelect } from './index';

// Hook select
export { type HookSelectValue } from './index';

export { type SelectAsFnReturnType, type SelectResultObj } from './index';

// Query internal types and utilities
export {
  getPrimaryKeys,
  getQuerySchema,
  type QuerySchema,
  type CreateCtx,
  type CreateData,
  type CreateMethodsNames,
  type CreateManyMethodsNames,
  type CreateSelf,
  type DbDomainArg,
  type DbExtension,
  type Rls,
  type RlsPolicy,
  type DbSharedOptions,
  type DbSqlMethod,
  type DbTableOptionScopes,
  type DbTableOptions,
  type DeleteMethodsNames,
  type GeneratorIgnore,
  type IsQuery,
  type MapTableScopesOption,
  type PickQueryInternal,
  type PickQueryQ,
  type PickQueryRelations,
  type PickQuerySelectableRelations,
  type PickQueryShape,
  type QueryAfterHook,
  type QueryBeforeActionHook,
  type QueryBeforeHook,
  type QueryData,
  type QueryHasWhere,
  type QueryInternal,
  type QueryManyTake,
  type QueryManyTakeOptional,
  type QueryOrExpression,
  type QueryReturnType,
  type QueryTake,
  type QueryScopes,
  type SelectableFromShape,
  type ShapeUniqueColumns,
  type SingleSqlItem,
  type Sql,
  type UniqueConstraints,
  type UpdateData,
  type WhereArg,
  type QueryThenShallowSimplify,
  type QueryCatch,
  type SelectAs,
} from './index';

export { type UpdateSelf } from './query/basic-features/mutate/update';
export { type QueryThen } from './query/then/then';

// Internal query functions (prefixed with _)
export {
  _appendQuery,
  _appendQueryOnUpsertCreate,
  _onUpsertUpdate,
  _prependWithOnUpsertCreate,
  _clone,
  _createDbSqlMethod,
  _hookSelectColumns,
  _orCreate,
  _prependWith,
  _queryCreate,
  _queryCreateMany,
  _queryCreateManyFrom,
  _queryDefaults,
  _queryDelete,
  _queryFindBy,
  _queryFindByOptional,
  _queryHookAfterCreate,
  _queryHookAfterUpdate,
  _queryInsert,
  _queryInsertForEachFrom,
  _queryInsertMany,
  _queryJoinOn,
  _queryRows,
  _querySelect,
  _queryTake,
  _queryTakeOptional,
  _queryUpdate,
  _queryUpdateOrThrow,
  _queryUpsert,
  _queryWhere,
  _queryWhereExists,
  _queryWhereIn,
  cloneQueryBaseUnscoped,
  isQueryReturnsAll,
  prepareSubQueryForSql,
} from './index';

export { _queryInsertManyFrom } from './query/basic-features/mutate/create-from';

// Column types (internal access)
export {
  ArrayColumn,
  BigIntColumn,
  BigSerialColumn,
  BitColumn,
  BitVaryingColumn,
  BooleanColumn,
  BoxColumn,
  ByteaColumn,
  CidrColumn,
  CircleColumn,
  CitextColumn,
  CustomTypeColumn,
  DateColumn,
  DecimalColumn,
  DomainColumn,
  DoublePrecisionColumn,
  EnumColumn,
  InetColumn,
  IntegerColumn,
  IntervalColumn,
  JSONColumn,
  JSONTextColumn,
  LineColumn,
  LsegColumn,
  MacAddr8Column,
  MacAddrColumn,
  MoneyColumn,
  PathColumn,
  PointColumn,
  PolygonColumn,
  PostgisGeographyPointColumn,
  RealColumn,
  SerialColumn,
  SmallIntColumn,
  SmallSerialColumn,
  StringColumn,
  TextColumn,
  TimeColumn,
  TimestampColumn,
  TimestampTZColumn,
  TsQueryColumn,
  TsVectorColumn,
  UUIDColumn,
  VarCharColumn,
  XMLColumn,
  type ArrayColumnValue,
} from './index';

// Virtual column (internal)
export { VirtualColumn } from './index';

// Raw SQL types
export {
  isRawSQL,
  rawSqlToCode,
  DynamicRawSQL,
  type RawSqlBase,
} from './index';
export {
  getSqlText,
  queryToSql,
  rawSqlToSql,
  quoteTableWithSchema,
  sqlToRawSql,
  type SingleSql,
} from './index';

// RawSql for relations
export { RawSql } from './index';

// Query utilities
export { setQueryObjectValueImmutable } from './index';

// SearchWeight
export { type SearchWeight } from './index';

// Relations
export {
  type RelationConfigBase,
  type RelationJoinQuery,
  type RelationsBase,
} from './index';

// Expression types
export {
  Expression,
  isExpression,
  templateLiteralSQLToCode,
  ValExpression,
  type TemplateLiteralArgs,
} from './index';

// Query basic features - AS
export { getQueryAs } from './index';
export { raw } from './index';
export { addTopCte, addTopCteSql } from './index';
export { addTableName } from './index';
export { pushQueryOnForOuter } from './index';
export { markRelationConditions, isRelationCondition } from './index';
export { createInternalCondition } from './index';
export { type FromArg, type FromResult } from './index';

// Merge
export { type MergeQuery } from './index';

// Colors
export { colors } from './index';

// QueryLogger
export {
  logParamToLogObject,
  logColors,
  type QueryLogger,
  type QueryLogObject,
  type QueryLogOptions,
} from './index';

// Storage
export { type StorageOptions } from './index';

// String escaping
export { escapeString, escapeForMigration } from './index';
export { backtickQuote, quoteObjectKey } from './index';

// Utility functions
export { exhaustive } from './index';

// Adapter
export {
  AdapterClass,
  TransactionAdapterClass,
  makeConnectRetryConfig,
  wrapAdapterFnWithConnectRetry,
  getDriverErrorCode,
  type Adapter,
  type TransactionAdapter,
  type DriverAdapter,
  type AdapterParams,
  type AdapterConfigBase,
  type QueryResult,
  type QueryResultRow,
  type AfterCommitStandaloneHook,
  type AdapterSchemaConfigOptions,
} from './index';

// Default privileges
export { getSupportedDefaultPrivileges, type DefaultPrivileges } from './index';

// Grants
export { type Grant } from './query/extra-features/grants/grants.db';

// Computed columns
export {
  type ComputedColumnsFromOptions,
  type ComputedOptionsConfig,
  type ComputedOptionsFactory,
} from './index';

// NoPrimaryKeyOption
export { type NoPrimaryKeyOption } from './index';

// _initQueryBuilder and DbResult
export { _initQueryBuilder, type DbResult, type DbOptions } from './index';

// AsyncState
export {
  type AsyncState,
  AsyncStateStorage,
  type SqlSessionState,
} from './index';

// Column utilities
export { type DbStructureDomainsMap } from './index';

// Column from db utilities
export { assignDbDataToColumn, type ColumnFromDbParams } from './index';

// Columns by type
export { makeColumnsByType, type ColumnsByType } from './index';

// Code generation utilities
export {
  addCode,
  codeToString,
  columnsShapeToCode,
  constraintToCode,
  constraintInnerToCode,
  excludeToCode,
  excludeInnerToCode,
  indexToCode,
  indexInnerToCode,
  primaryKeyInnerToCode,
  pushTableDataCode,
  referencesArgsToCode,
  type ColumnToCodeCtx,
  type Code,
  type Codes,
} from './index';

// Query data utilities
export {
  pushQueryValueImmutable,
  getClonedQueryData,
  type JoinedShapes,
} from './index';

// Upsert types
export { type UpsertData, type UpsertThis } from './index';

// Column name management (for migrations)
export {
  setCurrentColumnName,
  consumeColumnName,
  setDefaultLanguage,
} from './index';

// Unknown column (for raw SQL)
export { UnknownColumn } from './index';

// Transaction
export { type IsolationLevel, type TransactionOptions } from './index';

// Error types
export { CannotMutateReadOnlyTableError, OrchidOrmError } from './query/errors';
export { TransactionRolledBackError } from './index';
