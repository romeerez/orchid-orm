import { QueryInternal, Adapter } from 'pqb/internal';
import {
  RakeDbAst,
  IntrospectedStructure,
  makeDomainsMap,
  StructureToAstCtx,
  astToMigration,
} from 'rake-db';
import { processSchemas } from './generators/schemas.generator';
import { processExtensions } from './generators/extensions.generator';
import { processDomains } from './generators/domains.generator';
import { processEnums } from './generators/enums.generator';
import { processTables } from './generators/tables.generator';
import { CodeItems, CodeView } from './generate';
import { RakeDbConfig } from 'rake-db';
import { processRoles } from './generators/roles.generator';
import { processDefaultPrivileges } from './generators/default-privilege.generator';
import { processGrants } from './generators/grants.generator';
import { processViews } from './generators/views.generator';
import { processMaterializedViews } from './generators/materialized-views.generator';
import { recreateViews } from './generators/recreate-views.generator';
import {
  MigrationDecider,
  MigrationItemId,
  makeMigrationDecisionCtx,
} from './migration-decider';

export interface ComposeMigrationParams {
  /** All databases that the migration is for. */
  adapters: Adapter[];
  structureToAstCtx: StructureToAstCtx;
  codeItems: CodeItems;
  currentSchema: string;
  internal: QueryInternal;
  decider: MigrationDecider;
}

/**
 * This is needed to compare SQLs of table expressions.
 * Need to exclude table columns of pending types, such as enums or domains,
 * that aren't created yet from the SQL comparison.
 * Otherwise, the comparison fails because of the unknown types.
 */
export class PendingDbTypes {
  set = new Set<string>();
  add(schemaName: string | undefined = 'public', name: string) {
    this.set.add(`"${schemaName}"."${name}"`);
  }
}

/**
 * Columns whose type changes or that are dropped, and views that are dropped.
 * PostgreSQL rejects these changes while a view reads the column or the view.
 * Names are the ones that the items have in the database before the migration.
 */
export class ViewBlockers {
  private set = new Set<string>();

  add({ schema, name }: MigrationItemId, column?: string) {
    const item = `${schema}.${name}`;
    this.set.add(column === undefined ? item : `${item}.${column}`);
  }

  has({ schemaName, name, columns }: RakeDbAst.ViewDep): boolean {
    const item = `${schemaName}.${name}`;
    return (
      this.set.has(item) ||
      !!columns?.some((column) => this.set.has(`${item}.${column}`))
    );
  }
}

export const composeMigration = async (
  adapter: Adapter,
  config: RakeDbConfig,
  ast: RakeDbAst[],
  dbStructure: IntrospectedStructure,
  params: ComposeMigrationParams,
): Promise<string | undefined> => {
  const { structureToAstCtx, currentSchema } = params;
  const decisionCtx = makeMigrationDecisionCtx(params.decider, dbStructure);

  await processRoles(ast, dbStructure, params, decisionCtx);

  processDefaultPrivileges(ast, dbStructure, params);
  processGrants(ast, dbStructure, params);

  const domainsMap = makeDomainsMap(structureToAstCtx, dbStructure);

  await processSchemas(ast, dbStructure, params, decisionCtx);
  processExtensions(ast, dbStructure, params);

  const pendingDbTypes = new PendingDbTypes();
  const viewBlockers = new ViewBlockers();

  await processDomains(
    ast,
    adapter,
    domainsMap,
    dbStructure,
    params,
    pendingDbTypes,
  );
  await processEnums(ast, dbStructure, params, decisionCtx, pendingDbTypes);

  await processTables(
    ast,
    domainsMap,
    adapter,
    dbStructure,
    config,
    params,
    decisionCtx,
    pendingDbTypes,
    viewBlockers,
  );

  const existingViews = [
    ...(await processViews(ast, adapter, dbStructure, params)),
    ...(await processMaterializedViews(ast, adapter, dbStructure, params)),
  ];
  await recreateViews(
    ast,
    config,
    dbStructure,
    params,
    existingViews,
    viewBlockers,
  );

  return astToMigration(
    currentSchema,
    config,
    sortCreatedViews(ast, params.codeItems.views, currentSchema),
  );
};

/**
 * Returns `ast` with the created views in the order in which they are
 * configured, so that a view can read the ones before it.
 */
const sortCreatedViews = (
  ast: RakeDbAst[],
  codeViews: CodeView[],
  currentSchema: string,
): RakeDbAst[] => {
  const result: RakeDbAst[] = [];
  const createdViews = new Map<string, RakeDbAst>();
  for (const item of ast) {
    if (
      (item.type === 'view' || item.type === 'materializedView') &&
      item.action === 'create'
    ) {
      createdViews.set(`${item.schema ?? currentSchema}.${item.name}`, item);
    } else {
      result.push(item);
    }
  }

  for (const { q, name } of codeViews) {
    const item = createdViews.get(`${q.schema ?? currentSchema}.${name}`);
    if (item) result.push(item);
  }

  return result;
};
