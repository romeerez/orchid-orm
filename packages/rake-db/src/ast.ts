import {
  ColumnsShape,
  MaybeArray,
  NoPrimaryKeyOption,
  RecordString,
  RawSqlBase,
  TableData,
  type Column as QbColumn,
  type RlsPolicy,
  type Grant as PqbGrant,
} from 'pqb/internal';
import { DropMode } from './migration/migration';
import { DbStructure } from './generate/db-structure';

export type RakeDbAst =
  | RakeDbAst.Table
  | RakeDbAst.ChangeTable
  | RakeDbAst.RenameType
  | RakeDbAst.Schema
  | RakeDbAst.RenameSchema
  | RakeDbAst.Extension
  | RakeDbAst.Enum
  | RakeDbAst.EnumValues
  | RakeDbAst.RenameEnumValues
  | RakeDbAst.ChangeEnumValues
  | RakeDbAst.Domain
  | RakeDbAst.Collation
  | RakeDbAst.Constraint
  | RakeDbAst.RenameTableItem
  | RakeDbAst.View
  | RakeDbAst.MaterializedView
  | RakeDbAst.Role
  | RakeDbAst.RenameRole
  | RakeDbAst.ChangeRole
  | RakeDbAst.DefaultPrivilege
  | RakeDbAst.TableRls
  | RakeDbAst.Policy
  | RakeDbAst.PolicyChange
  | RakeDbAst.Grant;

export namespace RakeDbAst {
  export interface Table extends TableData {
    type: 'table';
    action: 'create' | 'drop';
    schema?: string;
    name: string;
    shape: ColumnsShape;
    noPrimaryKey: NoPrimaryKeyOption;
    createIfNotExists?: boolean;
    dropIfExists?: boolean;
    dropMode?: DropMode;
    comment?: string;
  }

  export interface ChangeTable {
    type: 'changeTable';
    schema?: string;
    name: string;
    comment?: string | [string, string] | null;
    shape: ChangeTableShape;
    add: TableData;
    drop: TableData;
  }

  // it can be an array to allow adding and dropping the same column in a single `changeTable`
  export type ChangeTableShape = Record<string, MaybeArray<ChangeTableItem>>;

  export type ChangeTableItem =
    | ChangeTableItem.Column
    | ChangeTableItem.Change
    | ChangeTableItem.Rename;

  export namespace ChangeTableItem {
    export interface Column {
      type: 'add' | 'drop';
      item: QbColumn;
      dropMode?: DropMode;
    }

    export interface Change {
      type: 'change';
      name?: string;
      from: ColumnChange;
      to: ColumnChange;
      using?: ChangeUsing;
    }

    export interface ChangeUsing {
      usingUp?: RawSqlBase;
      usingDown?: RawSqlBase;
    }

    export interface Rename {
      type: 'rename';
      name: string;
    }
  }

  export interface ColumnChange {
    column?: QbColumn;
    type?: string;
    collate?: string;
    default?: unknown | RawSqlBase;
    nullable?: boolean;
    comment?: string | null;
    compression?: string;
    primaryKey?: boolean;
    primaryKeyName?: string;
    checks?: QbColumn.Data.Check[];
    foreignKeys?: TableData.ColumnReferences[];
    indexes?: TableData.ColumnIndex[];
    excludes?: TableData.ColumnExclude[];
    identity?: TableData.Identity;
  }

  export interface RenameType {
    type: 'renameType';
    kind: 'TABLE' | 'TYPE' | 'DOMAIN';
    fromSchema?: string;
    from: string;
    toSchema?: string;
    to: string;
  }

  export interface Schema {
    type: 'schema';
    action: 'create' | 'drop';
    name: string;
  }

  export interface RenameSchema {
    type: 'renameSchema';
    from: string;
    to: string;
  }

  export interface ExtensionArg {
    version?: string;
    cascade?: boolean;
    createIfNotExists?: boolean;
    dropIfExists?: boolean;
  }

  export interface Extension extends ExtensionArg {
    type: 'extension';
    action: 'create' | 'drop';
    schema?: string;
    name: string;
  }

  export interface Enum {
    type: 'enum';
    action: 'create' | 'drop';
    schema?: string;
    name: string;
    values: [string, ...string[]];
    cascade?: boolean;
    dropIfExists?: boolean;
  }

  export interface EnumValues {
    type: 'enumValues';
    action: 'add' | 'drop';
    schema?: string;
    name: string;
    values: string[];
    place?: 'before' | 'after';
    relativeTo?: string;
    ifNotExists?: boolean;
  }

  export interface RenameEnumValues {
    type: 'renameEnumValues';
    schema?: string;
    name: string;
    values: RecordString;
  }

  export interface ChangeEnumValues {
    type: 'changeEnumValues';
    schema?: string;
    name: string;
    fromValues: string[];
    toValues: string[];
  }

  export interface Domain {
    type: 'domain';
    action: 'create' | 'drop';
    schema?: string;
    name: string;
    baseType: QbColumn;
  }

  // Database collation.
  export interface Collation {
    // Type of RakeDb.AST for the collation.
    type: 'collation';
    // Create or drop the collation.
    action: 'create' | 'drop';
    // Specify a schema to create collation in.
    schema?: string;
    // Name of the collation.
    name: string;
    // This is a shortcut for setting lcCollate and lcCType at once. If you specify this, you cannot specify either of those parameters.
    locale?: string;
    // Use the specified operating system locale for the lcCollate locale category.
    lcCollate?: string;
    // Use the specified operating system locale for the lcCType locale category.
    lcCType?: string;
    // Specifies the provider to use for locale services associated with this collation. Possible values are: icu, libc. libc is the default. The available choices depend on the operating system and build options.
    provider?: string;
    // Specifies whether the collation should use deterministic comparisons.
    // The default is true.
    // A deterministic comparison considers strings that are not byte-wise equal to be unequal even if they are considered logically equal by the comparison.
    // PostgreSQL breaks ties using a byte-wise comparison.
    // Comparison that is not deterministic can make the collation be, say, case- or accent-insensitive.
    // For that, you need to choose an appropriate LC_COLLATE setting and set the collation to not deterministic here.
    // Nondeterministic collations are only supported with the ICU provider.
    deterministic?: boolean;
    // Normally, it should be omitted.
    // This option is intended to be used by pg_upgrade for copying the version from an existing installation.
    version?: string;
    // The name of an existing collation to copy. The new collation will have the same properties as the existing one, but it will be an independent object.
    fromExisting?: string;
    // Create only if exists, ignore otherwise.
    createIfNotExists?: boolean;
    // Drop only if exists, throws error otherwise.
    dropIfExists?: boolean;
    // Add CASCADE when dropping a collation.
    cascade?: boolean;
  }

  export interface EnumOptions {
    createIfNotExists?: boolean;
    dropIfExists?: boolean;
  }

  export interface Constraint extends TableData.Constraint {
    type: 'constraint';
    action: 'create' | 'drop';
    tableSchema?: string;
    tableName: string;
  }

  export interface RenameTableItem {
    type: 'renameTableItem';
    kind: 'INDEX' | 'CONSTRAINT';
    tableSchema?: string;
    tableName: string;
    from: string;
    to: string;
  }

  export interface View {
    type: 'view';
    action: 'create' | 'drop';
    schema?: string;
    name: string;
    shape: ColumnsShape;
    sql: RawSqlBase;
    options: ViewOptions;
    deps: ViewDep[];
  }

  /**
   * Relation that a view reads.
   */
  export interface ViewDep {
    schemaName: string;
    name: string;
    /**
     * Columns of the relation that the view reads.
     */
    columns?: string[];
  }

  export interface ViewOptions {
    createOrReplace?: boolean;
    dropIfExists?: boolean;
    dropMode?: DropMode;
    temporary?: boolean;
    recursive?: boolean;
    columns?: string[];
    checkOption?: 'LOCAL' | 'CASCADED';
    securityBarrier?: boolean;
    securityInvoker?: boolean;
  }

  /**
   * Materialized view migration AST item.
   */
  export interface MaterializedView {
    /**
     * Identifies the AST item as a materialized view.
     */
    type: 'materializedView';
    /**
     * Creates or drops the materialized view.
     */
    action: 'create' | 'drop';
    /**
     * Schema containing the materialized view.
     */
    schema?: string;
    /**
     * Materialized view name without schema.
     */
    name: string;
    /**
     * Column shape used by generated migration dependency analysis.
     */
    shape: ColumnsShape;
    /**
     * SQL query used to define the materialized view.
     */
    sql: RawSqlBase;
    /**
     * Options used when creating or dropping the materialized view.
     */
    options: MaterializedViewOptions;
    /**
     * Relations referenced by the materialized view SQL definition.
     */
    deps: ViewDep[];
  }

  /**
   * Options for materialized view create and drop migrations.
   */
  export interface MaterializedViewOptions {
    /**
     * Drops the materialized view only when it exists.
     */
    dropIfExists?: boolean;
    /**
     * Drop behavior for dependent objects.
     */
    dropMode?: DropMode;
    /**
     * Explicit materialized view column names.
     */
    columns?: string[];
    /**
     * Adds WITH DATA or WITH NO DATA when creating the materialized view.
     */
    withData?: boolean;
  }

  /**
   * Options for refreshing a materialized view.
   */
  export interface RefreshMaterializedViewOptions {
    /**
     * Refreshes without blocking concurrent selects.
     */
    concurrently?: boolean;
    /**
     * Adds WITH DATA or WITH NO DATA to the refresh statement.
     */
    withData?: boolean;
  }

  export interface Role extends DbStructure.Role {
    type: 'role';
    action: 'create' | 'drop';
  }

  export interface RenameRole {
    type: 'renameRole';
    from: string;
    to: string;
  }

  export interface ChangeRole {
    type: 'changeRole';
    name: string;
    from: Partial<DbStructure.Role>;
    to: Partial<DbStructure.Role>;
  }

  interface DefaultPrivilegeSetting {
    privileges?: string[];
    grantablePrivileges?: string[];
  }

  export interface DefaultPrivilegeObjectConfig {
    tables?: DefaultPrivilegeSetting;
    sequences?: DefaultPrivilegeSetting;
    functions?: DefaultPrivilegeSetting;
    types?: DefaultPrivilegeSetting;
    schemas?: DefaultPrivilegeSetting;
    largeObjects?: DefaultPrivilegeSetting;
  }

  export interface DefaultPrivilege {
    type: 'defaultPrivilege';
    owner?: string;
    grantee: string;
    schema?: string;
    grant?: DefaultPrivilegeObjectConfig;
    revoke?: DefaultPrivilegeObjectConfig;
  }

  export interface TableRls {
    type: 'tableRls';
    action: 'enable' | 'disable' | 'force' | 'noForce';
    schema?: string;
    table: string;
  }

  export interface PolicyDefinition {
    as: RlsPolicy.PolicyMode;
    for?: RlsPolicy.PolicyCommand;
    to?: string[];
    using?: string;
    withCheck?: string;
  }

  export interface PolicyChangeDefinition {
    table?: string;
    name?: string;
    as?: RlsPolicy.PolicyMode;
    for?: RlsPolicy.PolicyCommand;
    to?: string[];
    using?: string;
    withCheck?: string;
  }

  export interface Policy extends PolicyDefinition {
    type: 'policy';
    action: 'create' | 'drop';
    schema?: string;
    table: string;
    name: string;
  }

  export interface PolicyChange {
    type: 'changePolicy';
    schema?: string;
    table: string;
    name: string;
    from: PolicyChangeDefinition;
    to: PolicyChangeDefinition;
  }

  export interface Grant extends PqbGrant.InternalPrivilege {
    type: 'grant';
    action: 'grant' | 'revoke';
    revokeMode?: 'CASCADE' | 'RESTRICT';
  }
}
