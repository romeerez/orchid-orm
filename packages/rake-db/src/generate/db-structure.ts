import {
  Adapter,
  EmptyObject,
  RecordUnknown,
  DefaultPrivileges,
  Grant as PqbGrant,
  type RlsPolicy,
  type RecordOptionalString,
  type SearchWeight,
} from 'pqb/internal';
import { RakeDbAst } from '../ast';

export namespace DbStructure {
  export interface TableNameAndSchemaName {
    schemaName: string;
    tableName: string;
  }

  export type RlsPolicyMode = RlsPolicy.PolicyMode;
  export type RlsPolicyCommand = RlsPolicy.PolicyCommand;

  export interface RlsPolicy extends TableNameAndSchemaName {
    name: string;
    mode: RlsPolicyMode;
    command: RlsPolicyCommand;
    roles: string[];
    using?: string;
    withCheck?: string;
  }

  export interface TableRls {
    enable: boolean;
    force: boolean;
    policies?: RlsPolicy[];
  }

  export interface Table {
    schemaName: string;
    name: string;
    comment?: string;
    rls?: TableRls;
    columns: Column[];
  }

  export interface View {
    schemaName: string;
    name: string;
    deps: RakeDbAst.View['deps'];
    isRecursive: boolean;
    with?: string[]; // ['check_option=LOCAL', 'security_barrier=true']
    columns: Column[];
    sql: string;
  }

  export interface MaterializedView {
    schemaName: string;
    name: string;
    deps: RakeDbAst.MaterializedView['deps'];
    columns: Column[];
    sql: string;
    isPopulated: boolean;
    tablespace?: string;
  }

  export interface Procedure {
    schemaName: string;
    name: string;
    returnSet: boolean;
    returnType: string;
    kind: string;
    isTrigger: boolean;
    types: string[];
    argTypes: string[];
    argModes: ('i' | 'o')[];
    argNames?: string[];
  }

  export interface Column extends TableNameAndSchemaName {
    name: string;
    typeSchema: string;
    type: string;
    arrayDims: number;
    maxChars?: number;
    numericPrecision?: number;
    numericScale?: number;
    dateTimePrecision?: number;
    default?: string;
    isNullable: boolean;
    // the column itself is nullable, but its domain is `NOT NULL`
    isNotNullByDomain?: boolean;
    collate?: string;
    compression?: 'pglz' | 'lz4';
    comment?: string;
    identity?: {
      always: boolean;
      start: number;
      increment: number;
      min?: number;
      max?: number;
      cache: number;
      cycle: boolean;
    };
    extension?: string;
    typmod: number;
  }

  export interface Index extends TableNameAndSchemaName {
    name: string;
    using: string;
    unique: boolean;
    /** Deferrability mode when the unique index is backed by a constraint. */
    deferrable?: false | 'immediate' | 'deferred';
    columns: (({ column: string } | { expression: string }) & {
      collate?: string;
      opclass?: string;
      order?: string;
      weight?: SearchWeight;
    })[];
    include?: string[];
    nullsNotDistinct?: boolean;
    with?: string;
    tablespace?: string;
    where?: string;
    tsVector?: boolean;
    language?: string;
    languageColumn?: string;
  }

  export interface Exclude extends Index {
    exclude: string[]; // array of operators for index columns and expressions
  }

  // FULL | PARTIAL | SIMPLE
  export type ForeignKeyMatch = 'f' | 'p' | 's';

  // a = no action, r = restrict, c = cascade, n = set null, d = set default
  export type ForeignKeyAction = 'a' | 'r' | 'c' | 'n' | 'd';

  export interface Constraint extends TableNameAndSchemaName {
    name: string;
    primaryKey?: string[];
    references?: References;
    check?: Check;
  }

  export interface References {
    foreignSchema: string;
    foreignTable: string;
    columns: string[];
    foreignColumns: string[];
    match: ForeignKeyMatch;
    onUpdate: ForeignKeyAction;
    onDelete: ForeignKeyAction;
  }

  export interface Check {
    columns?: string[];
    expression: string;
  }

  export interface Trigger extends TableNameAndSchemaName {
    triggerSchema: string;
    name: string;
    events: string[];
    activation: string;
    condition?: string;
    definition: string;
  }

  export interface Extension {
    schemaName: string;
    name: string;
    version?: string;
  }

  export interface Enum {
    schemaName: string;
    name: string;
    values: [string, ...string[]];
  }

  export interface Domain {
    schemaName: string;
    name: string;
    type: string;
    typeSchema: string;
    arrayDims: number;
    isNullable: boolean;
    maxChars?: number;
    numericPrecision?: number;
    numericScale?: number;
    dateTimePrecision?: number;
    collate?: string;
    default?: string;
    checks?: string[];
  }

  export interface Collation {
    schemaName: string;
    name: string;
    provider: string;
    deterministic: boolean;
    lcCollate?: string;
    lcCType?: string;
    locale?: string;
    version?: string;
  }

  export interface Role {
    name: string;
    super: boolean;
    inherit: boolean;
    createRole: boolean;
    createDb: boolean;
    canLogin: boolean;
    replication: boolean;
    connLimit: number;
    validUntil?: Date;
    bypassRls: boolean;
    config?: RecordOptionalString;
  }

  export interface DefaultPrivilegeConfig {
    privilege: string;
    isGrantable: boolean;
  }

  export interface DefaultPrivilegeObjectConfig {
    object: DefaultPrivileges.ObjectType;
    privilegeConfigs: DefaultPrivilegeConfig[];
  }

  export interface DefaultPrivilege {
    owner?: string;
    grantee: string;
    schema?: string;
    objectConfigs: DefaultPrivilegeObjectConfig[];
  }

  export type Grant = PqbGrant.InternalPrivilege;
}

export namespace RawDbStructure {
  export interface RlsPolicy {
    schemaName: string;
    tableName: string;
    name: string;
    mode: RlsPolicy.PolicyMode;
    command: RlsPolicy.PolicyCommand;
    roles: string[];
    using?: string;
    withCheck?: string;
  }

  export interface DefaultPrivilege {
    grantor: string;
    grantee: string;
    schema?: string;
    object:
      | 'relation'
      | 'sequence'
      | 'function'
      | 'type'
      | 'schema'
      | 'large_object';
    privileges: string[];
    isGrantables: boolean[];
  }

  export interface Grant {
    grantor: string;
    grantee: string;
    schema?: string;
    name: string;
    target:
      | 'schemas'
      | 'tables'
      | 'sequences'
      | 'routines'
      | 'types'
      | 'domains'
      | 'databases';
    privileges: string[];
    isGrantables: boolean[];
  }
}

const filterSchema = (table: string) =>
  `${table} !~ '^pg_' AND ${table} != 'information_schema'`;

const jsonAgg = (sql: string, as: string) =>
  `(SELECT coalesce(json_agg(t.*), '[]') FROM (${sql}) t) AS "${as}"`;

const columnsSql = ({
  schema,
  table,
  join = '',
  where,
}: {
  schema: string;
  table: string;
  join?: string;
  where: string;
}) => `SELECT
  ${schema}.nspname "schemaName",
  ${table}.relname "tableName",
  a.attname "name",
  t.typname "type",
  tn.nspname "typeSchema",
  a.attndims "arrayDims",
  information_schema._pg_char_max_length(tt.id, tt.mod) "maxChars",
  information_schema._pg_numeric_precision(tt.id, tt.mod) "numericPrecision",
  information_schema._pg_numeric_scale(tt.id,tt.mod) "numericScale",
  information_schema._pg_datetime_precision(tt.id,tt.mod) "dateTimePrecision",
  CAST(
    CASE WHEN a.attgenerated = ''
      THEN pg_get_expr(ad.adbin, ad.adrelid)
    END AS information_schema.character_data
  ) AS "default",
  NOT (a.attnotnull OR (t.typtype = 'd' AND t.typnotnull)) AS "isNullable",
  NULLIF(NOT a.attnotnull AND t.typtype = 'd' AND t.typnotnull, false) AS "isNotNullByDomain",
  co.collname AS "collate",
  NULLIF(a.attcompression, '') AS compression,
  pgd.description AS "comment",
  (
    CASE WHEN a.attidentity IN ('a', 'd') THEN (
      json_build_object(
        'always',
        a.attidentity = 'a',
        'start',
        seq.seqstart,
        'increment',
        seq.seqincrement,
        'min',
        nullif(seq.seqmin, 1),
        'max',
        nullif(seq.seqmax, (
          CASE t.typname
            WHEN 'int2' THEN 32767
            WHEN 'int4' THEN 2147483647
            WHEN 'int8' THEN 9223372036854775807
            ELSE NULL
            END
          )),
        'cache',
        seq.seqcache,
        'cycle',
        seq.seqcycle
      )
    ) END
  ) "identity",
  ext.extname "extension",
  a.atttypmod "typmod"
FROM pg_attribute a
${join}
LEFT JOIN pg_attrdef ad ON a.attrelid = ad.adrelid AND a.attnum = ad.adnum
JOIN pg_type t
  ON t.oid = (
    CASE WHEN a.attndims = 0
      THEN a.atttypid
      ELSE (SELECT t.typelem FROM pg_type t WHERE t.oid = a.atttypid)
    END
  )
JOIN LATERAL (
  SELECT
    CASE WHEN t.typtype = 'd' THEN t.typbasetype ELSE t.oid END id,
    CASE WHEN t.typtype = 'd' THEN t.typtypmod ELSE a.atttypmod END mod
) tt ON true
JOIN pg_namespace tn ON tn.oid = t.typnamespace
LEFT JOIN (pg_collation co JOIN pg_namespace nco ON (co.collnamespace = nco.oid))
  ON a.attcollation = co.oid AND (nco.nspname, co.collname) <> ('pg_catalog', 'default')
LEFT JOIN pg_catalog.pg_description pgd
  ON pgd.objoid = a.attrelid
 AND pgd.objsubid = a.attnum
LEFT JOIN (pg_depend dep JOIN pg_sequence seq ON (dep.classid = 'pg_class'::regclass AND dep.objid = seq.seqrelid AND dep.deptype = 'i'))
  ON (dep.refclassid = 'pg_class'::regclass AND dep.refobjid = ${table}.oid AND dep.refobjsubid = a.attnum)
LEFT JOIN pg_depend d ON d.objid = t.oid AND d.classid = 'pg_type'::regclass AND d.deptype = 'e'
LEFT JOIN pg_extension ext ON ext.oid = d.refobjid
WHERE a.attnum > 0
  AND NOT a.attisdropped
  AND ${where}
ORDER BY a.attnum`;

const schemasSql = `SELECT coalesce(json_agg(nspname ORDER BY nspname), '[]')
FROM pg_catalog.pg_namespace n
WHERE ${filterSchema('nspname')}`;

// `relkind` r = regular table, p = partitioned table.
const tablesSql = (rls?: boolean) => `SELECT
  nspname AS "schemaName",
  relname AS "name",
  obj_description(c.oid) AS comment,
  ${
    rls
      ? `(SELECT json_build_object(
        'enable', rc.relrowsecurity,
        'force', rc.relforcerowsecurity
      )
      FROM pg_class rc
      JOIN pg_namespace nr ON nr.oid = rc.relnamespace
      WHERE rc.relname = c.relname
        AND nr.nspname = n.nspname) AS "rls",`
      : ''
  }
  (SELECT coalesce(json_agg(t), '[]') FROM (${columnsSql({
    schema: 'n',
    table: 'c',
    where: 'a.attrelid = c.oid',
  })}) t) AS "columns"
FROM pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = relnamespace
WHERE (relkind = 'r' OR relkind = 'p')
  AND ${filterSchema('nspname')}
ORDER BY relname`;

// Relations that the view `c` reads, with the columns it reads.
const viewDepsSql = `(
    SELECT COALESCE(json_agg(t.*), '[]')
    FROM (
      SELECT
        ns.nspname AS "schemaName",
        obj.relname AS "name",
        COALESCE(
          json_agg(a.attname ORDER BY a.attname)
            FILTER (WHERE a.attname IS NOT NULL),
          '[]'
        ) AS "columns"
      FROM pg_rewrite rew
      JOIN pg_depend dep
        ON dep.classid = 'pg_rewrite'::regclass
       AND dep.objid = rew.oid
       AND dep.refclassid = 'pg_class'::regclass
      JOIN pg_class obj ON obj.oid = dep.refobjid
      JOIN pg_namespace ns ON ns.oid = obj.relnamespace
      LEFT JOIN pg_attribute a
        ON a.attrelid = dep.refobjid AND a.attnum = dep.refobjsubid
      WHERE rew.ev_class = c.oid AND obj.oid <> c.oid
      GROUP BY ns.nspname, obj.relname
      ORDER BY 1, 2
    ) t
  )`;

const viewsSql = `SELECT
  nc.nspname AS "schemaName",
  c.relname AS "name",
  ${viewDepsSql} "deps",
  right(substring(r.ev_action from ':hasRecursive \\w'), 1)::bool AS "isRecursive",
  array_to_json(c.reloptions) AS "with",
  (SELECT coalesce(json_agg(t), '[]') FROM (${columnsSql({
    schema: 'nc',
    table: 'c',
    where: 'a.attrelid = c.oid',
  })}) t) AS "columns",
  pg_get_viewdef(c.oid) AS "sql"
FROM pg_namespace nc
JOIN pg_class c
  ON nc.oid = c.relnamespace
 AND c.relkind = 'v'
 AND c.relpersistence != 't'
JOIN pg_rewrite r ON r.ev_class = c.oid
WHERE ${filterSchema('nc.nspname')}
ORDER BY c.relname`;

const materializedViewsSql = `SELECT
  nc.nspname AS "schemaName",
  c.relname AS "name",
  ${viewDepsSql} "deps",
  (SELECT coalesce(json_agg(t), '[]') FROM (${columnsSql({
    schema: 'nc',
    table: 'c',
    where: 'a.attrelid = c.oid',
  })}) t) AS "columns",
  pg_get_viewdef(c.oid) AS "sql",
  c.relispopulated AS "isPopulated",
  spc.spcname AS "tablespace"
FROM pg_namespace nc
JOIN pg_class c
  ON nc.oid = c.relnamespace
 AND c.relkind = 'm'
 AND c.relpersistence != 't'
JOIN pg_rewrite r ON r.ev_class = c.oid
LEFT JOIN pg_tablespace spc ON spc.oid = c.reltablespace
WHERE ${filterSchema('nc.nspname')}
ORDER BY c.relname`;

const indexesSql = `SELECT
  n.nspname "schemaName",
  t.relname "tableName",
  ic.relname "name",
  am.amname AS "using",
  i.indisunique "unique",
  CASE
    WHEN c.condeferrable AND c.condeferred THEN 'deferred'
    WHEN c.condeferrable THEN 'immediate'
  END AS "deferrable",
  (
    SELECT json_agg(
      (
        CASE WHEN t.e = 0
        THEN jsonb_build_object('expression', pg_get_indexdef(i.indexrelid, t.i::int4, false))
        ELSE jsonb_build_object('column', (
          (
            SELECT attname
            FROM pg_catalog.pg_attribute
            WHERE attrelid = i.indrelid
              AND attnum = t.e
          )
        ))
        END
      ) || (
        CASE WHEN i.indcollation[t.i - 1] = 0
        THEN '{}'::jsonb
        ELSE (
          SELECT (
            CASE WHEN collname = 'default'
            THEN '{}'::jsonb
            ELSE jsonb_build_object('collate', collname)
            END
          )
          FROM pg_catalog.pg_collation
          WHERE oid = i.indcollation[t.i - 1]
        )
        END
      ) || (
        SELECT
          CASE WHEN opcdefault AND attoptions IS NULL
          THEN '{}'::jsonb
          ELSE jsonb_build_object(
            'opclass', opcname || COALESCE('(' || array_to_string(attoptions, ', ') || ')', '')
          )
          END
        FROM pg_opclass
        LEFT JOIN pg_attribute
          ON attrelid = i.indexrelid
         AND attnum = t.i
        WHERE oid = i.indclass[t.i - 1]
      ) || (
        CASE WHEN i.indoption[t.i - 1] = 0
        THEN '{}'::jsonb
        ELSE jsonb_build_object(
          'order',
          CASE
            WHEN i.indoption[t.i - 1] = 1 THEN 'DESC NULLS LAST'
            WHEN i.indoption[t.i - 1] = 2 THEN 'ASC NULLS FIRST'
            WHEN i.indoption[t.i - 1] = 3 THEN 'DESC'
            ELSE NULL
          END
        )
        END
      )
    )
    FROM unnest(i.indkey[:indnkeyatts - 1]) WITH ORDINALITY AS t(e, i)
  ) "columns",
  (
    SELECT json_agg(
      (
        SELECT attname
        FROM pg_catalog.pg_attribute
        WHERE attrelid = i.indrelid
          AND attnum = j.e
      )
    )
    FROM unnest(i.indkey[indnkeyatts:]) AS j(e)
  ) AS "include",
  (to_jsonb(i.*)->'indnullsnotdistinct')::bool AS "nullsNotDistinct",
  NULLIF(pg_catalog.array_to_string(
    ic.reloptions || array(SELECT 'toast.' || x FROM pg_catalog.unnest(tc.reloptions) x),
    ', '
  ), '') AS "with",
  (
    SELECT tablespace
    FROM pg_indexes
    WHERE schemaname = n.nspname
      AND indexname = ic.relname
  ) AS tablespace,
  pg_get_expr(i.indpred, i.indrelid) AS "where",
  (
    CASE i.indisexclusion WHEN true
      THEN (
        SELECT json_agg(o.oprname)
        FROM pg_catalog.pg_constraint c, LATERAL unnest(c.conexclop) op_oid
        JOIN pg_operator o ON o.oid = op_oid
        WHERE c.conindid = ic.oid
      )
    END
  ) "exclude"
FROM pg_index i
JOIN pg_class t ON t.oid = i.indrelid
JOIN pg_namespace n ON n.oid = t.relnamespace
JOIN pg_class ic ON ic.oid = i.indexrelid
JOIN pg_am am ON am.oid = ic.relam
LEFT JOIN pg_constraint c
  ON c.conindid = ic.oid
 AND c.contype = 'u'
LEFT JOIN pg_catalog.pg_class tc ON (ic.reltoastrelid = tc.oid)
WHERE ${filterSchema('n.nspname')}
  AND NOT i.indisprimary
ORDER BY ic.relname`;

const constraintsSql = `SELECT
  s.nspname AS "schemaName",
  t.relname AS "tableName",
  c.conname AS "name",
  (
    SELECT json_agg(a.attname ORDER BY k.ordinality)
    FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = k.attnum
    WHERE contype = 'p'
  ) AS "primaryKey",
  (
    SELECT
      json_build_object(
        'foreignSchema',
        fs.nspname,
        'foreignTable',
        ft.relname,
        'columns',
        (
          SELECT json_agg(a.attname ORDER BY k.ordinality)
          FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
          JOIN pg_catalog.pg_attribute a
            ON a.attrelid = c.conrelid
           AND a.attnum = k.attnum
        ),
        'foreignColumns',
        (
          SELECT json_agg(a.attname ORDER BY k.ordinality)
          FROM unnest(c.confkey) WITH ORDINALITY AS k(attnum, ordinality)
          JOIN pg_catalog.pg_attribute a
            ON a.attrelid = c.confrelid
           AND a.attnum = k.attnum
        ),
        'match',
        c.confmatchtype,
        'onUpdate',
        c.confupdtype,
        'onDelete',
        c.confdeltype
      )
    FROM pg_class ft
    JOIN pg_catalog.pg_namespace fs ON fs.oid = ft.relnamespace
    WHERE contype = 'f' AND ft.oid = confrelid
  ) AS "references",
  (
    SELECT
      CASE conbin IS NULL
      WHEN false THEN
        json_build_object(
          'columns',
          json_agg(a.attname ORDER BY k.ordinality),
          'expression',
          pg_get_expr(conbin, conrelid)
        )
      END
    FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ordinality)
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.conrelid
     AND a.attnum = k.attnum
    WHERE conbin IS NOT NULL
  ) AS "check"
FROM pg_catalog.pg_constraint c
JOIN pg_class t ON t.oid = conrelid
JOIN pg_catalog.pg_namespace s
  ON s.oid = t.relnamespace
 AND contype IN ('p', 'f', 'c')
 AND ${filterSchema('s.nspname')}
ORDER BY c.conname`;

const triggersSql = `SELECT event_object_schema AS "schemaName",
  event_object_table AS "tableName",
  trigger_schema AS "triggerSchema",
  trigger_name AS name,
  json_agg(event_manipulation) AS events,
  action_timing AS activation,
  action_condition AS condition,
  action_statement AS definition
FROM information_schema.triggers
WHERE ${filterSchema('event_object_schema')}
GROUP BY event_object_schema, event_object_table, trigger_schema, trigger_name, action_timing, action_condition, action_statement
ORDER BY trigger_name`;

const extensionsSql = `SELECT
  nspname AS "schemaName",
  extname AS "name",
  extversion AS version
FROM pg_extension
JOIN pg_catalog.pg_namespace n ON n.oid = extnamespace
 AND ${filterSchema('n.nspname')}`;

const enumsSql = `SELECT
  n.nspname as "schemaName",
  t.typname as name,
  json_agg(e.enumlabel ORDER BY e.enumsortorder) as values
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_catalog.pg_namespace n ON n.oid = t.typnamespace
WHERE ${filterSchema('n.nspname')}
GROUP BY n.nspname, t.typname`;

const domainsSql = `SELECT
  n.nspname AS "schemaName",
  d.typname AS "name",
  t.typname AS "type",
  s.nspname AS "typeSchema",
  NOT d.typnotnull AS "isNullable",
  d.typndims AS "arrayDims",
  character_maximum_length AS "maxChars",
  numeric_precision AS "numericPrecision",
  numeric_scale AS "numericScale",
  datetime_precision AS "dateTimePrecision",
  collation_name AS "collate",
  domain_default AS "default",
  (
    SELECT json_agg(pg_get_expr(conbin, conrelid))
    FROM pg_catalog.pg_constraint c
    WHERE c.contypid = d.oid
  ) AS "checks"
FROM pg_catalog.pg_type d
JOIN pg_catalog.pg_namespace n ON n.oid = d.typnamespace
JOIN information_schema.domains i
  ON i.domain_schema = nspname
 AND i.domain_name = d.typname
JOIN pg_catalog.pg_type t
  ON (
    CASE WHEN d.typcategory = 'A'
      THEN t.typarray
      ELSE t.oid
    END
  ) = d.typbasetype
JOIN pg_catalog.pg_namespace s ON s.oid = t.typnamespace
WHERE d.typtype = 'd' AND ${filterSchema('n.nspname')}`;

const collationsSql = (version: number) => `SELECT
  nspname "schemaName",
  collname "name",
  CASE WHEN collprovider = 'i' THEN 'icu' WHEN collprovider = 'c' THEN 'libc' ELSE collprovider::text END "provider",
  collisdeterministic "deterministic",
  collcollate "lcCollate",
  collctype "lcCType",
  ${version >= 17 ? 'colllocale' : 'colliculocale'} "locale",
  collversion "version"
FROM pg_collation
JOIN pg_namespace n on pg_collation.collnamespace = n.oid
WHERE ${filterSchema('n.nspname')}`;

/**
 * Fixed oid of the bootstrap superuser created by `initdb` (`BOOTSTRAP_SUPERUSERID` in PostgreSQL sources).
 * Its name may differ from `postgres`, and it cannot be dropped.
 */
const BOOTSTRAP_SUPERUSER_OID = 10;

const roleSql = (params: {
  whereSql?: string;
}) => `SELECT COALESCE(json_agg(json_build_object(
  'name', rolname,
  'super', rolsuper,
  'inherit', rolinherit,
  'createRole', rolcreaterole,
  'createDb', rolcreatedb,
  'canLogin', rolcanlogin,
  'replication', rolreplication,
  'connLimit', rolconnlimit,
  'validUntil', rolvaliduntil,
  'bypassRls', rolbypassrls,
  'config', rolconfig
)), '[]') FROM pg_roles WHERE ${
  params.whereSql ??
  `oid != ${BOOTSTRAP_SUPERUSER_OID} AND rolname != 'postgres' AND rolname !~ '^pg_'`
}`;

const defaultPrivilegesSql = `SELECT COALESCE(json_agg(t.* ORDER BY t."schema", t."grantee", t."grantor", t."object"), '[]') FROM (
  SELECT
    (ae.grantor)::regrole "grantor",
    (ae.grantee)::regrole "grantee",
    (SELECT nspname FROM pg_namespace n WHERE n.oid = d.defaclnamespace) "schema",
    CASE d.defaclobjtype
      WHEN 'r' THEN 'relation'
      WHEN 'S' THEN 'sequence'
      WHEN 'f' THEN 'function'
      WHEN 'T' THEN 'type'
      WHEN 'n' THEN 'schema'
      WHEN 'L' THEN 'large_object'
      END "object",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_default_acl d
  JOIN LATERAL aclexplode(d.defaclacl) ae ON true
  WHERE d.defaclnamespace <> 0 OR ae.grantee <> d.defaclrole
  GROUP BY "grantor", "grantee", "schema", "object"
) t`;

const grantsSql = `SELECT COALESCE(json_agg(t.* ORDER BY t."target", t."schema", t."name", t."grantee", t."grantor"), '[]') FROM (
  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    n.nspname "schema",
    c.relname "name",
    'tables' "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) ae ON true
  WHERE c.relkind IN ('r', 'p', 'v')
    AND ${filterSchema('n.nspname')}
    AND ae.grantee <> c.relowner
  GROUP BY "grantor", "grantee", "schema", "name", "target"

  UNION ALL

  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    n.nspname "schema",
    c.relname "name",
    'sequences' "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('S', c.relowner))) ae ON true
  WHERE c.relkind = 'S'
    AND ${filterSchema('n.nspname')}
    AND ae.grantee <> c.relowner
  GROUP BY "grantor", "grantee", "schema", "name", "target"

  UNION ALL

  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    n.nspname "schema",
    p.proname "name",
    'routines' "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) ae ON true
  WHERE ${filterSchema('n.nspname')}
    AND ae.grantee <> p.proowner
  GROUP BY "grantor", "grantee", "schema", "name", "target"

  UNION ALL

  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    n.nspname "schema",
    t.typname "name",
    CASE WHEN t.typtype = 'd' THEN 'domains' ELSE 'types' END "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_type t
  JOIN pg_namespace n ON n.oid = t.typnamespace
  JOIN LATERAL aclexplode(coalesce(t.typacl, acldefault('T', t.typowner))) ae ON true
  WHERE t.typtype IN ('c', 'd', 'e', 'm', 'r')
    AND ${filterSchema('n.nspname')}
    AND ae.grantee <> t.typowner
  GROUP BY "grantor", "grantee", "schema", "name", "target"

  UNION ALL

  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    NULL "schema",
    n.nspname "name",
    'schemas' "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_namespace n
  JOIN LATERAL aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) ae ON true
  WHERE ${filterSchema('n.nspname')}
    AND ae.grantee <> n.nspowner
  GROUP BY "grantor", "grantee", "schema", "name", "target"

  UNION ALL

  SELECT
    (ae.grantor)::regrole "grantor",
    CASE
      WHEN ae.grantee = 0 THEN 'PUBLIC'
      ELSE (ae.grantee)::regrole::text
    END "grantee",
    NULL "schema",
    d.datname "name",
    'databases' "target",
    array_agg(ae.privilege_type ORDER BY ae.privilege_type) "privileges",
    array_agg(ae.is_grantable ORDER BY ae.privilege_type) "isGrantables"
  FROM pg_database d
  JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) ae ON true
  WHERE NOT d.datistemplate
    AND ae.grantee <> d.datdba
  GROUP BY "grantor", "grantee", "schema", "name", "target"
) t`;

const policiesSql = `SELECT
  n.nspname AS "schemaName",
  c.relname AS "tableName",
  p.polname AS "name",
  CASE WHEN p.polpermissive
    THEN 'PERMISSIVE'
    ELSE 'RESTRICTIVE'
  END AS "mode",
  CASE p.polcmd
    WHEN '*' THEN 'ALL'
    WHEN 'r' THEN 'SELECT'
    WHEN 'a' THEN 'INSERT'
    WHEN 'w' THEN 'UPDATE'
    WHEN 'd' THEN 'DELETE'
  END AS "command",
  ARRAY(
    SELECT COALESCE(r.rolname, 'public')
    FROM unnest(p.polroles) roleOid
    LEFT JOIN pg_roles r ON r.oid = roleOid
    ORDER BY roleOid = 0 DESC, COALESCE(r.rolname, 'public')
  ) AS "roles",
  pg_get_expr(p.polqual, p.polrelid) AS "using",
  pg_get_expr(p.polwithcheck, p.polrelid) AS "withCheck"
FROM pg_policy p
JOIN pg_class c ON c.oid = p.polrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
ORDER BY n.nspname, c.relname, p.polname`;

// procedures
// `SELECT
//   n.nspname AS "schemaName",
//   proname AS name,
//   proretset AS "returnSet",
//   (
//     SELECT typname FROM pg_type WHERE oid = prorettype
//   ) AS "returnType",
//   prokind AS "kind",
//   coalesce((
//     SELECT true FROM information_schema.triggers
//     WHERE n.nspname = trigger_schema AND trigger_name = proname
//     LIMIT 1
//   ), false) AS "isTrigger",
//   coalesce((
//     SELECT json_agg(pg_type.typname)
//     FROM unnest(coalesce(proallargtypes, proargtypes)) typeId
//     JOIN pg_type ON pg_type.oid = typeId
//   ), '[]') AS "types",
//   coalesce(to_json(proallargtypes::int[]), to_json(proargtypes::int[])) AS "argTypes",
//   coalesce(to_json(proargmodes), '[]') AS "argModes",
//   to_json(proargnames) AS "argNames"
// FROM pg_proc p
// JOIN pg_namespace n ON p.pronamespace = n.oid
// WHERE ${filterSchema('n.nspname')}`

const sql = (version: number, params?: IntrospectDbStructureParams) =>
  `SELECT (${schemasSql}) AS "schemas", ${jsonAgg(
    tablesSql(params?.rls),
    'tables',
  )}, ${
    params?.loadViews
      ? `${jsonAgg(viewsSql, 'views')}, ${jsonAgg(
          materializedViewsSql,
          'materializedViews',
        )}, `
      : ''
  }${jsonAgg(
    indexesSql,
    'indexes',
  )}, ${jsonAgg(constraintsSql, 'constraints')}, ${jsonAgg(
    triggersSql,
    'triggers',
  )}, ${jsonAgg(extensionsSql, 'extensions')}, ${jsonAgg(
    enumsSql,
    'enums',
  )}, ${jsonAgg(domainsSql, 'domains')}, ${jsonAgg(
    collationsSql(version),
    'collations',
  )}${params?.roles ? `, (${roleSql(params.roles)}) AS "roles"` : ''}${
    params?.loadDefaultPrivileges
      ? `, (${defaultPrivilegesSql}) AS "defaultPrivileges"`
      : ''
  }${params?.loadGrants ? `, (${grantsSql}) AS "grants"` : ''}${
    params?.rls ? `, ${jsonAgg(policiesSql, 'policies')}` : ''
  }`;

export interface IntrospectedStructure {
  version: number;
  schemas: string[];
  tables: DbStructure.Table[];
  views?: DbStructure.View[];
  materializedViews?: DbStructure.MaterializedView[];
  indexes: DbStructure.Index[];
  excludes: DbStructure.Exclude[];
  constraints: DbStructure.Constraint[];
  triggers: DbStructure.Trigger[];
  extensions: DbStructure.Extension[];
  enums: DbStructure.Enum[];
  domains: DbStructure.Domain[];
  collations: DbStructure.Collation[];
  roles?: DbStructure.Role[];
  defaultPrivileges?: DbStructure.DefaultPrivilege[];
  grants?: DbStructure.Grant[];
  managedRolesSql?: string;
}

interface RawIntrospectedStructure {
  schemas: string[];
  tables: DbStructure.Table[];
  views?: DbStructure.View[];
  materializedViews?: DbStructure.MaterializedView[];
  indexes: DbStructure.Index[];
  excludes: DbStructure.Exclude[];
  constraints: DbStructure.Constraint[];
  triggers: DbStructure.Trigger[];
  extensions: DbStructure.Extension[];
  enums: DbStructure.Enum[];
  domains: DbStructure.Domain[];
  collations: DbStructure.Collation[];
  roles?: DbStructure.Role[];
  defaultPrivileges?: RawDbStructure.DefaultPrivilege[];
  grants?: RawDbStructure.Grant[];
  policies?: RawDbStructure.RlsPolicy[];
  managedRolesSql?: string;
}

interface IntrospectDbStructureParams {
  rls?: boolean;
  roles?: {
    whereSql?: string;
  };
  // Load views for callers that intend to reconcile managed views.
  loadViews?: boolean;
  loadDefaultPrivileges?: boolean;
  loadGrants?: boolean;
}

export async function getDbVersion(db: Adapter): Promise<number> {
  const {
    rows: [{ version: versionString }],
  } = await db.query<{ version: string }>('SELECT version()');

  return +(versionString.match(/\d+/) as string[])[0];
}

export async function introspectDbSchema(
  db: Adapter,
  params?: IntrospectDbStructureParams,
): Promise<IntrospectedStructure> {
  const version = await getDbVersion(db);

  const data = await db.query<RawIntrospectedStructure>(sql(version, params));
  const raw = data.rows[0];

  for (const domain of raw.domains) {
    domain.checks = domain.checks?.filter((check) => check);
    nullsToUndefined(domain);
  }

  for (const table of raw.tables) {
    processColumns(table.columns);
  }

  for (const view of raw.views || []) {
    processColumns(view.columns);
  }

  for (const materializedView of raw.materializedViews || []) {
    nullsToUndefined(materializedView);
    processColumns(materializedView.columns);
  }

  const indexes: DbStructure.Index[] = [];
  const excludes: DbStructure.Exclude[] = [];

  for (const index of raw.indexes) {
    nullsToUndefined(index);
    if (!index.deferrable) index.deferrable = undefined;

    for (const column of index.columns) {
      if (!('expression' in column)) continue;

      const s = column.expression;
      const columnR = `"?\\w+"?`;
      const langR = `(${columnR}|'\\w+'::regconfig)`;
      const firstColumnR = `[(]*${columnR}`;
      const concatR = `\\|\\|`;
      const restColumnR = ` ${concatR} ' '::text\\) ${concatR} ${columnR}\\)`;
      const coalesceColumn = `COALESCE\\(${columnR}, ''::text\\)`;
      const tsVectorR = `to_tsvector\\(${langR}, (${firstColumnR}|${restColumnR}|${coalesceColumn})+\\)`;
      const weightR = `'\\w'::"char"`;
      const setWeightR = `setweight\\(${tsVectorR}, ${weightR}\\)`;
      const setWeightOrTsVectorR = `(${setWeightR}|${tsVectorR})`;

      const match = s.match(
        new RegExp(`^([\\(]*${setWeightOrTsVectorR}[\\)]*( ${concatR} )?)+$`),
      );
      if (!match) continue;

      let language: string | undefined;
      let languageColumn: string | undefined;
      const tokens = match[0]
        .match(
          new RegExp(
            `setweight\\(|to_tsvector\\(${langR}|[:']?${columnR}\\(?`,
            'g',
          ),
        )
        ?.reduce<
          (
            | { kind: 'weight'; value: SearchWeight }
            | { kind: 'column'; value: string }
          )[]
        >((acc, token) => {
          if (
            token === 'setweight(' ||
            token === 'COALESCE(' ||
            token[0] === ':'
          )
            return acc;

          if (token.startsWith('to_tsvector(')) {
            if (token[12] === "'") {
              language = token.slice(13, -12);
            } else {
              languageColumn = token.slice(12);
            }
          } else if (token[0] === "'") {
            acc.push({ kind: 'weight', value: token[1] as SearchWeight });
          } else {
            if (token[0] === '"') token = token.slice(1, -1);
            acc.push({ kind: 'column', value: token });
          }

          return acc;
        }, []);

      if (!tokens) continue;

      index.language = language;
      index.languageColumn = languageColumn;
      index.tsVector = true;
      index.columns = [];

      for (const token of tokens) {
        if (token.kind === 'column') {
          index.columns.push({
            column: token.value,
          });
        } else if (token.kind === 'weight') {
          index.columns[index.columns.length - 1].weight = token.value;
        }
      }
    }

    ((index as DbStructure.Exclude).exclude ? excludes : indexes).push(index);
  }

  raw.indexes = indexes;
  raw.excludes = excludes;

  if (raw.roles) {
    for (const role of raw.roles) {
      nullsToUndefined(role);

      if (role.validUntil) {
        role.validUntil =
          (role.validUntil as unknown) === 'infinity'
            ? undefined
            : new Date(role.validUntil);
      }

      if (role.config) {
        const arr = role.config as unknown as string[];
        role.config = Object.fromEntries(
          arr.map((item) => {
            const i = item.indexOf('=');
            const key = item.slice(0, i);
            const value = item.slice(i + 1);
            return [
              key,
              value[0] === '"'
                ? value.slice(1, -1).replaceAll('""', '"')
                : value,
            ];
          }),
        );
      }
    }
  }

  if (raw.policies) {
    const policiesByTable = raw.policies.reduce((acc, policy) => {
      nullsToUndefined(policy);

      const key = `${policy.schemaName}.${policy.tableName}`;
      const existing = acc.get(key);

      const mappedPolicy: DbStructure.RlsPolicy = {
        schemaName: policy.schemaName,
        tableName: policy.tableName,
        name: policy.name,
        mode: policy.mode,
        command: policy.command,
        roles: policy.roles,
        using: policy.using,
        withCheck: policy.withCheck,
      };

      if (existing) {
        existing.push(mappedPolicy);
      } else {
        acc.set(key, [mappedPolicy]);
      }

      return acc;
    }, new Map<string, DbStructure.RlsPolicy[]>());

    for (const table of raw.tables) {
      if (!table.rls) continue;

      table.rls.policies =
        policiesByTable.get(`${table.schemaName}.${table.name}`) ?? [];
    }
  }

  const grants = raw.grants?.map(mapRawGrant);

  const {
    policies: _policies,
    grants: _grants,
    ...structureWithoutPolicies
  } = raw;

  return {
    version,
    ...structureWithoutPolicies,
    grants,
    defaultPrivileges: raw.defaultPrivileges && [
      ...raw.defaultPrivileges
        .reduce((acc, privilege) => {
          nullsToUndefined(privilege);

          const key = `${privilege.grantor}.${privilege.grantee}.${privilege.schema}`;
          const existing = acc.get(key);

          const objectType =
            privilege.object === 'relation'
              ? 'TABLES'
              : privilege.object === 'sequence'
                ? 'SEQUENCES'
                : privilege.object === 'function'
                  ? 'FUNCTIONS'
                  : privilege.object === 'type'
                    ? 'TYPES'
                    : privilege.object === 'schema'
                      ? 'SCHEMAS'
                      : privilege.object === 'large_object'
                        ? 'LARGE_OBJECTS'
                        : null;

          if (!objectType) {
            throw new Error(
              `Unknown default privilege object type: ${privilege.object}`,
            );
          }

          const objectConfig: DbStructure.DefaultPrivilegeObjectConfig = {
            object: objectType,
            privilegeConfigs: privilege.privileges.map((priv, i) => ({
              privilege: priv,
              isGrantable: privilege.isGrantables[i],
            })),
          };

          if (existing) {
            existing.objectConfigs.push(objectConfig);
          } else {
            acc.set(key, {
              owner: privilege.grantor,
              grantee: privilege.grantee,
              schema: privilege.schema,
              objectConfigs: [objectConfig],
            });
          }

          return acc;
        }, new Map<string, DbStructure.DefaultPrivilege>())
        .values(),
    ],
  };
}

const mapRawGrant = (raw: RawDbStructure.Grant): DbStructure.Grant => {
  nullsToUndefined(raw);

  const privileges: string[] = [];
  const grantablePrivileges: string[] = [];

  for (let i = 0; i < raw.privileges.length; i++) {
    const list = raw.isGrantables[i] ? grantablePrivileges : privileges;
    list.push(raw.privileges[i]);
  }

  const grant: DbStructure.Grant = {
    to: [raw.grantee],
    grantedBy: raw.grantor,
    [raw.target]: raw.schema ? [`${raw.schema}.${raw.name}`] : [raw.name],
  } as DbStructure.Grant;

  if (privileges.length) {
    grant.privileges = privileges;
  }

  if (grantablePrivileges.length) {
    grant.grantablePrivileges = grantablePrivileges;
  }

  return grant;
};

const processColumns = (columns: DbStructure.Column[]) => {
  for (const column of columns) {
    nullsToUndefined(column);
    if (column.identity) nullsToUndefined(column.identity);
    if (column.compression) {
      column.compression =
        (column.compression as string) === 'p' ? 'pglz' : 'lz4';
    }
  }
};

const nullsToUndefined = (obj: EmptyObject) => {
  for (const key in obj) {
    if ((obj as RecordUnknown)[key] === null)
      (obj as RecordUnknown)[key] = undefined;
  }
};
