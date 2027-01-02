import { Adapter } from 'pqb/internal';
import {
  IntrospectedStructure,
  RakeDbAst,
  RakeDbConfig,
  RakeDbError,
} from 'rake-db';
import { ComposeMigrationParams, ViewBlockers } from '../compose-migration';
import { getCodeTableGrants } from './grants.generator';

/**
 * View that is both in the database and in the code.
 */
export interface ExistingView {
  /** Drops the view that is in the database. */
  from: RakeDbAst.View | RakeDbAst.MaterializedView;
  /** Creates the view that is in the code. */
  to: RakeDbAst.View | RakeDbAst.MaterializedView;
}

/**
 * Recreates views that block other changes of the migration, together with views
 * that read them. For changed views, it uses the operations that are already in
 * `ast`.
 *
 * PostgreSQL drops everything that is attached to a view together with it, so
 * it throws if any of the databases has something that the code doesn't define.
 */
export const recreateViews = async (
  ast: RakeDbAst[],
  config: RakeDbConfig,
  dbStructure: IntrospectedStructure,
  params: ComposeMigrationParams,
  existingViews: ExistingView[],
  viewBlockers: ViewBlockers,
) => {
  const { currentSchema } = params;
  const views = collectViewsToRecreate(
    ast,
    existingViews,
    viewBlockers,
    currentSchema,
  );
  if (!views.length) return;

  const codeGrants = getCodeTableGrants(dbStructure, params);
  const grantAsts: RakeDbAst.Grant[] = [];
  const problems: string[] = [];
  for (const { from, to } of views) {
    const { schema = currentSchema, name } = from;
    const view = `${schema}.${name}`;
    const grants = codeGrants.filter((grant) => grant.target === view);

    let viewProblems;
    if (from.type === 'materializedView') {
      viewProblems = ['is a materialized view'];
    } else if (to.type === 'materializedView') {
      viewProblems = ['becomes a materialized view'];
    } else {
      viewProblems = await getViewProblems(ast, config, params, from, grants);
    }
    for (const problem of viewProblems) {
      problems.push(`- ${from.schema ? view : name} ${problem}`);
    }

    if (!ast.includes(from)) ast.push(from, to);

    for (const grant of grants) {
      const grantAst: Omit<RakeDbAst.Grant, 'action'> = {
        type: 'grant',
        to: [grant.to],
        tables: [grant.outputTarget],
        privileges: [...grant.privileges],
        grantablePrivileges: [...grant.grantablePrivileges],
      };
      grantAsts.push(
        // `revoke` is for rollback, to grant on the old view
        { ...grantAst, action: 'revoke' },
        { ...grantAst, action: 'grant' },
      );
    }
  }

  if (problems.length) {
    throw new RakeDbError(
      `To change what these views read, they have to be dropped and created again, but this can't be generated:\n${problems.join(
        '\n',
      )}\nWrite this migration manually: https://orchid-orm.netlify.app/guide/views#changing-what-a-view-reads`,
    );
  }

  ast.push(...grantAsts);
};

/**
 * View that is in the database. It has no `to` if the migration removes it.
 */
type DbView = Pick<ExistingView, 'from'> & Partial<ExistingView>;

/**
 * Collects views that have to be recreated because of other changes of the
 * migration: of tables, or of views that they read or that read them. Also
 * collects changed views whose grants change.
 *
 * It doesn't collect a view that is recreated only because its own definition
 * is changed.
 */
const collectViewsToRecreate = (
  ast: RakeDbAst[],
  existingViews: ExistingView[],
  viewBlockers: ViewBlockers,
  currentSchema: string,
): ExistingView[] => {
  const getName = ({ schema = currentSchema, name }: ExistingView['from']) =>
    `${schema}.${name}`;

  const reads = (view: DbView, other: DbView) =>
    view.from.deps.some(
      (dep) => `${dep.schemaName}.${dep.name}` === getName(other.from),
    );

  const views: DbView[] = [...existingViews];
  const dropped = new Set<DbView>();
  for (const from of ast) {
    if (!isView(from) || from.action !== 'drop') continue;

    let view = views.find((view) => view.from === from);
    if (!view) {
      view = {
        from,
        // a regular view can be replaced with a materialized one, or vice versa
        to: ast
          .filter(isView)
          .find(
            (to) => to.action === 'create' && getName(to) === getName(from),
          ),
      };
      views.push(view);
    }
    dropped.add(view);
  }

  const addBlocker = ({ from }: DbView) =>
    viewBlockers.add({
      schema: from.schema ?? currentSchema,
      name: from.name,
    });

  const collected = new Set<DbView>();
  const collect = (view: DbView) => {
    collected.add(view);
    addBlocker(view);
  };

  const removed = [...dropped].filter((view) => !view.to);
  for (const view of views) {
    if (dropped.has(view)) {
      if (view.to) addBlocker(view);
    } else if (removed.some((other) => reads(view, other))) {
      collect(view);
    }
  }

  // repeat it while views are collected: each of them blocks the views that read
  // it, also through removed views
  let size;
  do {
    size = collected.size;
    for (const view of views) {
      if (
        !collected.has(view) &&
        view.from.deps.some((dep) => viewBlockers.has(dep))
      ) {
        collect(view);
      }
    }
  } while (collected.size > size);

  const readers = [...collected];
  for (const view of dropped) {
    if (
      readers.some((reader) => reads(reader, view)) ||
      hasGrantChanges(ast, 'tables', view.from, currentSchema) ||
      // `astToMigration` doesn't distinguish a routine from a view with the same
      // name, so its grants affect the order of recreating the view too
      hasGrantChanges(ast, 'routines', view.from, currentSchema)
    ) {
      collected.add(view);
    }
  }

  return [...collected].filter((view): view is ExistingView => !!view.to);
};

const isView = (
  ast: RakeDbAst,
): ast is RakeDbAst.View | RakeDbAst.MaterializedView =>
  ast.type === 'view' || ast.type === 'materializedView';

const hasGrantChanges = (
  ast: RakeDbAst[],
  targetKey: 'tables' | 'routines',
  { schema, name }: Pick<ExistingView['from'], 'schema' | 'name'>,
  currentSchema: string,
): boolean =>
  ast.some(
    (item) =>
      item.type === 'grant' &&
      item[targetKey]?.some(
        (target) =>
          target === `${schema ?? currentSchema}.${name}` ||
          (!schema && target === name),
      ),
  );

type CodeGrants = ReturnType<typeof getCodeTableGrants>;

interface DbViewGrant {
  to: string;
  privilege: string;
  isGrantable: boolean;
}

interface DbViewState {
  database: string;
  problems: string[];
  grants: DbViewGrant[];
  // what PostgreSQL grants on a new view by default, including to its owner
  defaultGrants: DbViewGrant[];
}

/**
 * Finds what would be lost if the view was recreated.
 */
const getViewProblems = async (
  ast: RakeDbAst[],
  { transactionSearchPath }: RakeDbConfig,
  { adapters, currentSchema }: ComposeMigrationParams,
  { schema, name }: ExistingView['from'],
  codeGrants: CodeGrants,
): Promise<string[]> => {
  const problems = new Set<string>();

  // SQL of the view from the database has no schemas for what is in the current
  // search path, so with another one rollback could create a different view
  if (transactionSearchPath) {
    problems.add(
      'could read other tables after rollback because of `transactionSearchPath`',
    );
  }

  const viewSchema = schema ?? currentSchema;
  const changesGrants =
    hasGrantChanges(ast, 'tables', { schema, name }, currentSchema) ||
    ast.some(
      (item) =>
        item.type === 'defaultPrivilege' &&
        (item.grant?.tables || item.revoke?.tables) &&
        (!item.schema || item.schema === viewSchema),
    );
  if (changesGrants) {
    problems.add('has privileges that change in the same migration');
  }

  for (const adapter of adapters) {
    if (!schema && getAdapterSchema(adapter) !== currentSchema) {
      problems.add(
        'is in the default schema, which is different in the databases',
      );
      continue;
    }

    const { rows } = await adapter.query<DbViewState>(viewStateSql, [
      viewSchema,
      name,
    ]);
    const state = rows[0];
    if (!state) {
      problems.add('is in a schema that is renamed in the same migration');
      continue;
    }

    const inDatabase =
      adapters.length > 1 ? ` in the database ${state.database}` : '';
    for (const problem of state.problems) problems.add(problem + inDatabase);

    if (!changesGrants && !isSameGrants(state, codeGrants)) {
      problems.add(`has privileges that differ from the code${inDatabase}`);
    }
  }

  return [...problems];
};

const isSameGrants = (
  { grants, defaultGrants }: DbViewState,
  codeGrants: CodeGrants,
): boolean => {
  const actual = new Map<string, boolean>();
  for (const grant of grants) addGrant(actual, grant);

  const expected = new Map<string, boolean>();
  for (const grant of defaultGrants) addGrant(expected, grant);
  for (const { to, privileges, grantablePrivileges } of codeGrants) {
    for (const privilege of privileges) {
      addGrant(expected, { to, privilege, isGrantable: false });
    }
    for (const privilege of grantablePrivileges) {
      addGrant(expected, { to, privilege, isGrantable: true });
    }
  }

  if (actual.size !== expected.size) return false;
  for (const [key, isGrantable] of actual) {
    if (expected.get(key) !== isGrantable) return false;
  }
  return true;
};

const addGrant = (
  map: Map<string, boolean>,
  { to, privilege, isGrantable }: DbViewGrant,
) => {
  const key = `${privilege} ${to}`;
  map.set(key, isGrantable || !!map.get(key));
};

const getAdapterSchema = (adapter: Adapter): string => {
  const schema = adapter.getSchema();
  return (typeof schema === 'function' ? schema() : schema) ?? 'public';
};

const makeGrantsSql = (acls: string) => `(
    SELECT coalesce(json_agg(json_build_object(
      'to', CASE acl.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(acl.grantee) END,
      'privilege', acl.privilege_type,
      'isGrantable', acl.is_grantable
    )), '[]')
    FROM (${acls}) acls(acl_items), aclexplode(acls.acl_items) acl
  )`;

// PostgreSQL drops objects with the 'a' (auto) dependency together with the
// view: triggers, rules, column defaults, owned sequences.
const viewStateSql = `SELECT
  current_database() "database",
  (
    SELECT coalesce(json_agg(p.problem), '[]')
    FROM (
      SELECT 'belongs to another role' problem
      WHERE pg_get_userbyid(c.relowner) <> current_user

      UNION ALL

      SELECT DISTINCT
        CASE d.deptype WHEN 'a' THEN 'has ' ELSE 'is read by ' END ||
          pg_describe_object(d.classid, d.objid, d.objsubid)
      FROM pg_depend d
      WHERE d.refclassid = 'pg_class'::regclass
        AND d.refobjid = c.oid
        AND (d.deptype = 'a' OR d.classid = 'pg_policy'::regclass)

      UNION ALL

      SELECT 'has comments'
      WHERE EXISTS (
        SELECT 1 FROM pg_description d
        WHERE d.classoid = 'pg_class'::regclass AND d.objoid = c.oid
      )

      UNION ALL

      SELECT 'has security labels'
      WHERE EXISTS (
        SELECT 1 FROM pg_seclabel l
        WHERE l.classoid = 'pg_class'::regclass AND l.objoid = c.oid
      )

      UNION ALL

      SELECT 'has column privileges'
      WHERE EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL
      )

      UNION ALL

      SELECT 'has privileges that were granted by another role'
      WHERE EXISTS (
        SELECT 1 FROM aclexplode(c.relacl) acl WHERE acl.grantor <> c.relowner
      )
    ) p
  ) "problems",
  ${makeGrantsSql(
    `SELECT coalesce(c.relacl, acldefault('r', c.relowner))`,
  )} "grants",
  ${makeGrantsSql(`
      SELECT coalesce(
        (
          SELECT d.defaclacl FROM pg_default_acl d
          WHERE d.defaclrole = c.relowner
            AND d.defaclobjtype = 'r'
            AND d.defaclnamespace = 0
        ),
        acldefault('r', c.relowner)
      )
      UNION ALL
      SELECT d.defaclacl FROM pg_default_acl d
      WHERE d.defaclrole = c.relowner
        AND d.defaclobjtype = 'r'
        AND d.defaclnamespace = c.relnamespace
    `)} "defaultGrants"
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = $1 AND c.relname = $2`;
