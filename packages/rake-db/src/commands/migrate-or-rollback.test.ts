import {
  migrate,
  MigrateConfig,
  migrateConfigDefaults,
  MigrateFnParams,
  redo,
  rollback,
  runMigration,
} from './migrate-or-rollback';
import {
  noop,
  pathToLog,
  DefaultColumnTypes,
  DefaultSchemaConfig,
  AdapterClass,
} from 'pqb/internal';
import {
  ChangeCallback,
  createMigrationChangeFn,
  pushChange,
} from '../migration/change';
import {
  asMock,
  testAdapter,
  testDbOptions,
  useTestDatabase,
  testDefaultColumnTypes,
} from 'test-utils';
import { createDbWithAdapter } from 'pqb';
import { testConfig } from '../rake-db.test-utils';
import { getMigrations } from '../migration/migrations-set';
import {
  createMigrationsSchemaAndTable,
  deleteMigratedVersion,
  getMigratedVersionsMap,
  NoMigrationsTableError,
  saveMigratedVersion,
} from '../migration/manage-migrated-versions';
import { RakeDbConfig } from 'rake-db';
import { SilentQueries } from '../migration/migration';
import { mockChangeLogger } from './mock-migrations/mock-change';
import { queryLock } from '../common';
import path from 'node:path';
import { createTableFactory } from 'orchid-orm';

jest.mock('../common', () => {
  const actual = jest.requireActual('../common');
  return {
    ...actual,
    queryLock: jest.fn(actual.queryLock),
  };
});

jest.mock('../migration/migrations-set', () => {
  const actual = jest.requireActual('../migration/migrations-set');
  return {
    getMigrations: jest.fn(
      (ctx: unknown, config: { migrations?: unknown }, ...args: unknown[]) =>
        config.migrations
          ? actual.getMigrations(ctx, config, ...args)
          : { migrations: [] },
    ),
  };
});

jest.mock('../migration/manage-migrated-versions', () => {
  const actual = jest.requireActual('../migration/manage-migrated-versions');
  return {
    ...actual,
    saveMigratedVersion: jest.fn(actual.saveMigratedVersion),
    getMigratedVersionsMap: jest.fn(actual.getMigratedVersionsMap),
    deleteMigratedVersion: jest.fn(actual.deleteMigratedVersion),
    createMigrationsSchemaAndTable: jest.fn(
      actual.createMigrationsSchemaAndTable,
    ),
  };
});

describe('migrate-or-rollback', () => {
  beforeEach(jest.clearAllMocks);

  const adapter = testAdapter;
  const dbName = new URL(testDbOptions.databaseURL as string).pathname.slice(1);
  const config = { ...testConfig, log: true };
  let migrationFiles: { path: string; version: string; load(): void }[] = [];
  let migratedVersions: string[] = [];
  let currentConfig = undefined as unknown as MigrateConfig;

  const commonArrange = <
    T extends {
      files?: typeof migrationFiles;
      versions?: string[];
      config?: MigrateConfig;
    },
  >(
    config: T,
  ): T => {
    if (config.files) migrationFiles = config.files;

    currentConfig = config.config ??= testConfig;
    return config;
  };

  const act = (
    fn: typeof migrate | typeof rollback | typeof redo,
    params?: MigrateFnParams,
  ) => fn(adapter, currentConfig, params);

  const assert = {
    getMigrationsUp: (conf: RakeDbConfig) =>
      expect(getMigrations).toHaveBeenCalledWith(
        expect.any(Object),
        conf,
        true,
      ),

    getMigrationsDown: (conf: RakeDbConfig) =>
      expect(getMigrations).toHaveBeenCalledWith(
        expect.any(Object),
        conf,
        false,
      ),

    savedMigrationVersions: (files: { version: string; name: string }[]) =>
      expect(
        asMock(saveMigratedVersion).mock.calls.map((call) => ({
          version: call[1],
          name: call[2],
        })),
      ).toEqual(
        files.map((file) => ({ version: file.version, name: file.name })),
      ),

    deletedMigratedVersions: (files: { version: string; name: string }[]) =>
      expect(
        asMock(deleteMigratedVersion).mock.calls.map((call) => ({
          version: call[1],
          name: call[2],
        })),
      ).toEqual(
        files.map((file) => ({ version: file.version, name: file.name })),
      ),

    logs: (
      startMessage: 'migrating' | 'rolling back' | 'reapplying' | undefined,
      args: (
        | { migrated: { path: string } }
        | { rolledBack: { path: string } }
      )[],
    ) => {
      const expected: [string][] = [];

      if (startMessage) {
        expected.push([
          startMessage === 'migrating'
            ? `Migrating database ${dbName}\n`
            : startMessage === 'rolling back'
              ? `Rolling back database ${dbName}\n`
              : `Reapplying migrations for database ${dbName}\n`,
        ]);
      }

      for (const arg of args) {
        expected.push(
          'migrated' in arg
            ? [`Migrated ${pathToLog(arg.migrated.path)}\n`]
            : [`Rolled back ${pathToLog(arg.rolledBack.path)}\n`],
        );
      }

      expect(asMock(config.logger?.log).mock.calls).toEqual(expected);
    },
  };

  describe('with test transaction', () => {
    useTestDatabase();
    const arrange = commonArrange;

    it('should create migrations table even in transaction', async () => {
      const migrationsTable = 'non-existent';

      arrange({
        files: [],
        versions: [],
        config: {
          ...testConfig,
          migrations: {},
          migrationsTable,
        },
      });

      await act(migrate);

      await expect(
        adapter.query(`SELECT * FROM "${migrationsTable}"`),
      ).resolves.not.toThrow();
    });

    it('should create migrations table in the transactionSearchPath schema', async () => {
      const migrationsTable = 'non-existent';

      arrange({
        files: [],
        versions: [],
        config: {
          migrations: {},
          migrationsTable,
          transactionSearchPath: 'schema',
        },
      });

      await act(migrate);

      await expect(
        adapter.query(`SELECT * FROM "schema"."${migrationsTable}"`),
      ).resolves.not.toThrow();
    });

    it('should use `snakeCase` and `language` from the `baseTable` option, should propagate `noPrimaryKey` option to migrations', async () => {
      let options: unknown;

      const change = createMigrationChangeFn({
        columnTypes: testConfig.columnTypes,
      });

      asMock(getMigratedVersionsMap).mockResolvedValueOnce({
        map: {},
        sequence: [],
      });

      asMock(getMigrations).mockResolvedValueOnce({
        migrations: [
          {
            version: '001',
            path: 'path',
            async load() {
              change(async (db) => {
                options = db.options;
              });
            },
          },
        ],
      });

      await migrate(adapter, {
        migrations: {},
        defineTable: createTableFactory({
          snakeCase: true,
          language: 'lang',
        }).defineTable,
        noPrimaryKey: 'ignore',
      });

      expect(options).toMatchObject({
        snakeCase: true,
        language: 'lang',
        noPrimaryKey: 'ignore',
      });
    });

    it('should use `defineTable` metadata in programmatic migrations', async () => {
      let options: unknown;

      const defineTable = {
        types: testConfig.columnTypes,
        exportAs: 'defineTable',
        getFilePath: () => '/path/to/table.ts',
        snakeCase: true,
        language: 'lang',
        nowSQL: `now() AT TIME ZONE 'UTC'`,
      };

      const change = createMigrationChangeFn({
        columnTypes: defineTable.types,
      });

      asMock(getMigratedVersionsMap).mockResolvedValueOnce({
        map: {},
        sequence: [],
      });

      asMock(getMigrations).mockResolvedValueOnce({
        migrations: [
          {
            version: '001',
            path: 'define-table-path',
            async load() {
              change(async (db) => {
                options = db.options;
              });
            },
          },
        ],
      });

      await migrate(adapter, {
        migrations: {},
        defineTable,
        noPrimaryKey: 'ignore',
      });

      expect(options).toMatchObject({
        snakeCase: true,
        language: 'lang',
        noPrimaryKey: 'ignore',
        defineTable,
      });
    });

    it('should not log "Migrated" when log option is false', async () => {
      asMock(getMigratedVersionsMap).mockResolvedValueOnce({
        map: {},
        sequence: [],
      });

      const change = createMigrationChangeFn({
        columnTypes: testConfig.columnTypes,
      });

      expect(saveMigratedVersion).not.toHaveBeenCalled();

      await migrate(adapter, {
        migrations: {
          '0001_test': async () => ({
            default: change(async () => {}),
          }),
        },
        log: false,
        logger: mockChangeLogger,
      });

      expect(saveMigratedVersion).toHaveBeenCalled();
      expect(mockChangeLogger.log.mock.calls).toEqual([]);
    });

    it('should inherit query logging from the db passed to migrate', async () => {
      const logger = {
        log: jest.fn(),
        error: jest.fn(),
        warn: noop,
      };

      const db = createDbWithAdapter({
        adapter: testAdapter,
        columnTypes: testDefaultColumnTypes,
        log: { colors: false },
        logger,
      });

      const change = createMigrationChangeFn({
        columnTypes: testConfig.columnTypes,
      });

      expect(saveMigratedVersion).not.toHaveBeenCalled();

      const migrations = {
        '0001_create_issue658_table': async () => ({
          default: change(async (db) => {
            await db.createTable('issue658_user');
          }),
        }),
      };

      await migrate(db, {
        migrations,
        migrationsTable: 'issue658SchemaMigrations',
      });

      expect(saveMigratedVersion).toHaveBeenCalled();
      expect(logger.log.mock.calls.flat()).toEqual([
        expect.stringContaining('Created migration versions table'),
        expect.stringContaining('Migrating database'),
        expect.stringContaining('CREATE TABLE "issue658_user"'),
        expect.stringContaining('Migrated file'),
      ]);
    });

    describe('migration lock', () => {
      const getHeldAdvisoryLockKeys = async () => {
        // `pg_locks` shows a bigint advisory key split into `classid` (high half) and `objid` (low half) with `objsubid = 1`,
        // see https://www.postgresql.org/docs/current/view-pg-locks.html
        const { rows } = await adapter.query<{ key: string }>(
          `SELECT ((classid::bigint << 32) | objid::bigint)::text AS key
          FROM pg_locks
          WHERE locktype = 'advisory' AND objsubid = 1 AND pid = pg_backend_pid()`,
        );
        return rows.map((row) => row.key);
      };

      it('should take the default advisory lock', async () => {
        arrange({ config: { ...testConfig, migrations: {} } });

        await act(migrate);

        expect(await getHeldAdvisoryLockKeys()).toEqual([
          '8582141715823621641',
        ]);
      });

      it('should take the advisory lock with `migrationLockKey`', async () => {
        arrange({
          config: {
            ...testConfig,
            migrations: {},
            migrationLockKey: 1234567890123456789n,
          },
        });

        await act(migrate);

        expect(await getHeldAdvisoryLockKeys()).toEqual([
          '1234567890123456789',
        ]);
      });
    });
  });

  describe('with mocked dependencies', () => {
    const arrange: typeof commonArrange = (config) => {
      commonArrange(config);

      const versions = config.versions || migratedVersions;
      asMock(getMigratedVersionsMap).mockResolvedValueOnce({
        map: Object.fromEntries(
          versions.map((version) => [version, version + '.ts']),
        ),
        sequence: versions.map(Number),
      });

      return config;
    };

    // a directory per test, so that tests don't share cached migration changes
    let testDir = 0;

    const makeFile = (version: number, load: () => void = jest.fn()) => ({
      path: `path/${testDir}/000${version}_file.ts`,
      name: `file.ts`,
      version: `000${version}`,
      load,
    });

    let files: ReturnType<typeof makeFile>[];

    const change = (
      fn: ChangeCallback<DefaultColumnTypes<DefaultSchemaConfig>>,
    ) => {
      pushChange({ fn: fn as never, config });
    };

    /**
     * Like `import`, evaluates the migration file only on the first call,
     * and returns the same module on the subsequent calls.
     */
    const mockImport = (fn: () => void) => {
      let module: object | undefined;
      return () => {
        if (!module) {
          change(async () => fn());
          module = {};
        }
        return module;
      };
    };

    const transactionSpy = jest.spyOn(AdapterClass.prototype, 'transaction');

    beforeAll(() => {
      asMock(queryLock).mockImplementation(noop);
      asMock(getMigrations).mockImplementation((_ctx, _config, up) => ({
        migrations: up ? migrationFiles : [...migrationFiles].reverse(),
      }));
      asMock(saveMigratedVersion).mockImplementation(noop);
      asMock(getMigratedVersionsMap).mockImplementation(() => ({
        map: {},
        sequence: [],
      }));
      asMock(deleteMigratedVersion).mockImplementation(noop);
      asMock(createMigrationsSchemaAndTable).mockImplementation(noop);
    });

    beforeEach(() => {
      jest.clearAllMocks();
      testDir++;
      files = [makeFile(1), makeFile(2), makeFile(3), makeFile(4)];
    });

    afterAll(async () => {
      await adapter.close();
    });

    describe('migrate', () => {
      it('should accept processed RakeDbConfig', async () => {
        await migrate(adapter, testConfig);
      });

      it('should process file migrations options', async () => {
        const imp = (path: string) => import(path);

        await migrate(adapter, {
          basePath: __dirname,
          migrationsPath: 'path/to/migrations',
          import: imp,
        });

        expect(getMigrations).toHaveBeenCalledWith(
          expect.any(Object),
          {
            ...migrateConfigDefaults,
            basePath: __dirname,
            migrationsPath: path.join(__dirname, 'path/to/migrations'),
            import: imp,
          },
          true,
        );
      });

      it('should use transactionSearchPath with a single transaction', async () => {
        let searchPath: string | undefined;

        arrange({
          files: [
            makeFile(1, () => {
              change(async (db) => {
                const {
                  rows: [row],
                } = await db.query`SHOW search_path`;

                searchPath = row.search_path;
              });
            }),
          ],
          config: {
            ...testConfig,
            transaction: 'single',
            transactionSearchPath: () => 'schema',
          },
        });

        await act(migrate);

        expect(searchPath).toBe('schema');
      });

      it('should use transactionSearchPath with a per-migration transaction', async () => {
        let searchPath: string | undefined;

        arrange({
          files: [
            makeFile(1, () => {
              change(async (db) => {
                const {
                  rows: [row],
                } = await db.query`SHOW search_path`;

                searchPath = row.search_path;
              });
            }),
          ],
          config: {
            ...testConfig,
            transaction: 'per-migration',
            transactionSearchPath: () => 'schema',
          },
        });

        await act(migrate);

        expect(searchPath).toBe('schema');
      });

      it('should fail on gaps in sequential migrations', async () => {
        arrange({
          files: [files[0], files[2]],
        });

        await expect(act(migrate)).rejects.toThrow(
          `There is a gap between migrations ${files[0].path} and ${files[2].path}`,
        );
      });

      it('should fail when there are equally numbered migrations', async () => {
        arrange({
          files: [files[0], files[0]],
        });

        await expect(act(migrate)).rejects.toThrow(
          `Found migrations with the same number: ${files[0].path} and ${files[0].path}`,
        );
      });

      it('should work properly', async () => {
        const env = arrange({
          files: files.slice(0, 3),
          versions: ['0001'],
          config: {
            ...config,
            basePath: __dirname,
            beforeChange: jest.fn(),
            afterChange: jest.fn(),
            afterChangeCommit: jest.fn(),
            beforeMigrate: jest.fn(),
            afterMigrate: jest.fn(),
          },
        });

        await act(migrate);

        expect(transactionSpy).toHaveBeenCalledTimes(1);

        assert.getMigrationsUp(env.config);

        expect(env.config.beforeChange).toHaveBeenCalled();
        expect(env.config.afterChange).toHaveBeenCalled();
        expect(env.config.afterChangeCommit).toHaveBeenCalled();
        expect(env.config.beforeMigrate).toHaveBeenCalled();
        expect(env.config.afterMigrate).toHaveBeenCalled();

        files.forEach((file, i) => {
          if (i === 1 || i === 2) {
            expect(file.load).toHaveBeenCalled();
          } else {
            expect(file.load).not.toHaveBeenCalled();
          }
        });

        assert.savedMigrationVersions([files[1], files[2]]);

        assert.logs('migrating', [
          { migrated: files[1] },
          { migrated: files[2] },
        ]);
      });

      it('should create migrations table if it not exist', async () => {
        asMock(getMigratedVersionsMap).mockRejectedValueOnce(
          new NoMigrationsTableError(),
        );

        arrange({
          files: [],
          config,
        });

        asMock(createMigrationsSchemaAndTable).mockResolvedValueOnce(undefined);

        await act(migrate);

        assert.getMigrationsUp(config);
        expect(createMigrationsSchemaAndTable).toHaveBeenCalled();

        for (const file of files) {
          expect(file.load).not.toHaveBeenCalled();
        }

        assert.savedMigrationVersions([]);
        assert.logs(undefined, []);
      });

      it('should call multiple change callbacks from top to bottom', async () => {
        arrange({
          files: [files[0]],
          versions: [],
          config,
        });

        const called: string[] = [];
        asMock(files[0].load).mockImplementation(() => {
          change(async () => {
            called.push('one');
          });
          change(async () => {
            called.push('two');
          });
        });

        await act(migrate);

        expect(called).toEqual(['one', 'two']);
      });

      it('should use the returned `default` from `load` fn for a changes if it exists', async () => {
        const changes1 = { fn: jest.fn(), config: {} };
        const changes2 = { fn: jest.fn(), config: {} };

        arrange({
          files: [
            {
              ...files[0],
              load: async () => {
                return { default: changes1 };
              },
            },
            {
              ...files[1],
              load: async () => {
                return { default: changes2 };
              },
            },
          ],
          versions: [],
          config,
        });

        await act(migrate);

        expect(changes1.fn).toHaveBeenCalled();
        expect(changes2.fn).toHaveBeenCalled();
      });

      it('should migrate array of changes returned in `default` from `load`', async () => {
        const changes1 = { fn: jest.fn(), config: {} };
        const changes2 = { fn: jest.fn(), config: {} };

        arrange({
          files: [
            {
              ...files[0],
              load: async () => {
                return { default: [changes1, changes2] };
              },
            },
          ],
          versions: [],
        });

        await act(migrate);

        expect(changes1.fn).toHaveBeenCalled();
        expect(changes2.fn).toHaveBeenCalled();
      });

      it('should throw when `forceDefaultExports` is true and migration has no default export', async () => {
        arrange({
          files: [
            {
              ...files[0],
              load: noop,
            },
          ],
          versions: [],
          config: {
            ...config,
            forceDefaultExports: true,
          },
        });

        await expect(act(migrate)).rejects.toThrow(
          `Missing a default export in ${files[0].path} migration`,
        );
      });

      it('should not share changes between migrations with the same key from different sets', async () => {
        const applied: string[] = [];
        const importA = mockImport(() => applied.push('a'));
        const importB = mockImport(() => applied.push('b'));

        // all migrations have the same key
        for (const load of [importA, importB, importA]) {
          arrange({ files: [makeFile(1, load)], versions: [] });
          await act(migrate);
        }

        expect(applied).toEqual(['a', 'b', 'a']);
      });

      it('should call processMigrateConfig to handle log option', async () => {
        arrange({
          files: [],
          config: { migrations: {} },
        });

        await act(migrate);

        expect(getMigrations).toHaveBeenCalledWith(
          expect.any(Object),
          {
            ...migrateConfigDefaults,
            migrations: {},
          },
          true,
        );
      });

      it('should throw if there is a not migrated migration of version lower than the last migrated', async () => {
        arrange({
          files: [makeFile(1), makeFile(2), makeFile(3)],
          versions: ['0001', '0003'],
        });

        await expect(act(migrate)).rejects.toThrow(
          `Cannot migrate 0002_file.ts because the higher position 0003.ts was already migrated.\nRun \`**db command** up force\` to rollback the above migrations and migrate all`,
        );
      });
    });

    describe('migrate force', () => {
      it('should rollback to the first out of order migration and then migrate all', async () => {
        const called: [version: number, dir: 'up' | 'down'][] = [];
        const load = (version: number) =>
          jest.fn(() => {
            pushChange({
              fn: async (_, up) => {
                called.push([version, up ? 'up' : 'down']);
              },
              config,
            });
          });

        const env = arrange({
          files: [
            makeFile(1, load(1)),
            makeFile(2, load(2)),
            makeFile(3, load(3)),
            makeFile(4, load(4)),
            makeFile(5, load(5)),
          ],
          versions: ['0001', '0004', '0005'],
          config: {
            ...config,
            beforeChange: jest.fn(),
            afterChange: jest.fn(),
            afterChangeCommit: jest.fn(),
            beforeRollback: jest.fn(),
            afterRollback: jest.fn(),
            beforeMigrate: jest.fn(),
            afterMigrate: jest.fn(),
          },
        });

        await act(migrate, { force: true });

        expect(env.config.beforeChange).toHaveBeenCalled();
        expect(env.config.afterChange).toHaveBeenCalled();
        expect(env.config.afterChangeCommit).toHaveBeenCalled();
        expect(env.config.beforeRollback).toHaveBeenCalled();
        expect(env.config.afterRollback).toHaveBeenCalled();
        expect(env.config.beforeMigrate).toHaveBeenCalled();
        expect(env.config.afterMigrate).toHaveBeenCalled();

        assert.getMigrationsUp(env.config);

        expect(called).toEqual([
          [5, 'down'],
          [4, 'down'],
          [2, 'up'],
          [3, 'up'],
          [4, 'up'],
          [5, 'up'],
        ]);
      });
    });

    describe('rollback', () => {
      it('should work properly', async () => {
        const env = arrange({
          files: files.slice(0, 3),
          versions: ['0001', '0002'],
          config: {
            ...config,
            beforeChange: jest.fn(),
            afterChange: jest.fn(),
            afterChangeCommit: jest.fn(),
            beforeRollback: jest.fn(),
            afterRollback: jest.fn(),
          },
        });

        await act(rollback);

        expect(env.config.beforeChange).toHaveBeenCalled();
        expect(env.config.afterChange).toHaveBeenCalled();
        expect(env.config.afterChangeCommit).toHaveBeenCalled();
        expect(env.config.beforeRollback).toHaveBeenCalled();
        expect(env.config.afterRollback).toHaveBeenCalled();

        assert.getMigrationsDown(env.config);

        files.forEach((file, i) => {
          if (i === 1) {
            expect(file.load).toHaveBeenCalled();
          } else {
            expect(file.load).not.toHaveBeenCalled();
          }
        });

        assert.deletedMigratedVersions([files[1]]);

        assert.logs('rolling back', [{ rolledBack: files[1] }]);
      });

      it('should create migrations table if it not exist', async () => {
        asMock(getMigratedVersionsMap).mockRejectedValueOnce(
          new NoMigrationsTableError(),
        );

        arrange({
          files: [],
          config,
        });

        asMock(createMigrationsSchemaAndTable).mockResolvedValueOnce(undefined);

        await act(rollback);

        assert.getMigrationsDown(config);
        expect(createMigrationsSchemaAndTable).toHaveBeenCalled();

        for (const file of files) {
          expect(file.load).not.toHaveBeenCalled();
        }

        assert.deletedMigratedVersions([]);
        assert.logs(undefined, []);
      });

      it('should call multiple change callbacks from top to bottom', async () => {
        arrange({
          files: [files[0]],
          versions: [files[0].version],
        });

        const called: string[] = [];
        asMock(files[0].load).mockImplementation(() => {
          change(async () => {
            called.push('one');
          });
          change(async () => {
            called.push('two');
          });
        });

        await act(rollback);

        expect(called).toEqual(['two', 'one']);
      });

      it('should call processMigrateConfig to handle log option', async () => {
        arrange({
          files: [],
          config: { migrations: {} },
        });

        await act(rollback);

        expect(getMigrations).toHaveBeenCalledWith(
          expect.any(Object),
          {
            ...migrateConfigDefaults,
            migrations: {},
          },
          false,
        );
      });
    });

    describe('redo', () => {
      it('should rollback and migrate', async () => {
        const callbackCalls: string[] = [];

        arrange({
          files,
          versions: files.slice(0, 3).map((file) => file.version),
          config: {
            ...config,
            basePath: __dirname,
            beforeChange: async () => {
              callbackCalls.push('beforeChange');
            },
            afterChange: async () => {
              callbackCalls.push('afterChange');
            },
            afterChangeCommit: async () => {
              callbackCalls.push('afterChangeCommit');
            },
            beforeMigrate: async () => {
              callbackCalls.push('beforeMigrate');
            },
            afterMigrate: async () => {
              callbackCalls.push('afterMigrate');
            },
            beforeRollback: async () => {
              callbackCalls.push('beforeRollback');
            },
            afterRollback: async () => {
              callbackCalls.push('afterRollback');
              migratedVersions = [files[3].version];
            },
          },
        });

        const ranMigrations: [string, boolean][] = [];
        for (const file of files) {
          asMock(file.load).mockImplementationOnce(() => {
            change(async (_, up) => {
              ranMigrations.push([file.path, up]);
            });
          });
        }

        await act(redo, { count: 2 });

        expect(callbackCalls).toEqual([
          'beforeRollback',
          'beforeChange',
          'afterChange',
          'afterRollback',
          'beforeMigrate',
          'beforeChange',
          'afterChange',
          'afterMigrate',
          'afterChangeCommit',
        ]);

        expect(asMock(getMigrations).mock.calls).toEqual([
          [expect.any(Object), expect.any(Object), true],
        ]);

        expect(ranMigrations).toEqual([
          [files[2].path, false],
          [files[1].path, false],
          [files[1].path, true],
          [files[2].path, true],
        ]);

        assert.deletedMigratedVersions([files[2], files[1]]);
        assert.savedMigrationVersions([files[1], files[2]]);

        assert.logs('reapplying', [
          { rolledBack: files[2] },
          { rolledBack: files[1] },
          { migrated: files[1] },
          { migrated: files[2] },
        ]);
      });

      it('should call processMigrateConfig to handle log option', async () => {
        arrange({
          files: [],
          versions: [],
          config: { migrations: {} },
        });

        await act(redo);

        expect(getMigrations).toHaveBeenCalledWith(
          expect.any(Object),
          {
            ...migrateConfigDefaults,
            migrations: {},
          },
          true,
        );
      });

      it('should migrate just one if number argument is not provided', async () => {
        arrange({
          files,
          versions: files.map((file) => file.version),
          config: {
            ...config,
            afterRollback: async () => {
              const last = migratedVersions[migratedVersions.length - 1];
              migratedVersions = migratedVersions.filter(
                (version) => version !== last,
              );
            },
          },
        });

        await act(redo);

        assert.logs('reapplying', [
          { rolledBack: files[3] },
          { migrated: files[3] },
        ]);
      });

      it('should rollback migration changes bottom to top, then migrate them top to bottom', async () => {
        const executed: string[] = [];

        const file = {
          path: 'file1',
          version: '0001',
          load() {
            pushChange({ fn: top, config });
            async function top() {
              executed.push('top');
            }

            pushChange({ fn: bottom, config });
            async function bottom() {
              executed.push('bottom');
            }
          },
        };

        arrange({
          files: [file],
          versions: ['0001'],
          config: {
            ...config,
            afterRollback: async () => {
              migratedVersions = [];
            },
          },
        });

        await act(redo);

        expect(executed).toEqual(['bottom', 'top', 'top', 'bottom']);
      });
    });

    describe('transaction per migration', () => {
      it('should wrap every migration into its own transaction', async () => {
        const env = arrange({
          files: files.slice(0, 3),
          versions: ['0001'],
          config: {
            ...config,
            basePath: __dirname,
            transaction: 'per-migration',
          },
        });

        await act(migrate);

        expect(transactionSpy).toHaveBeenCalledTimes(2);

        assert.getMigrationsUp(env.config);

        files.forEach((file, i) => {
          if (i === 1 || i === 2) {
            expect(file.load).toHaveBeenCalled();
          } else {
            expect(file.load).not.toHaveBeenCalled();
          }
        });

        assert.savedMigrationVersions([files[1], files[2]]);

        assert.logs('migrating', [
          { migrated: files[1] },
          { migrated: files[2] },
        ]);
      });

      it('should save and delete the version outside of the ended transaction and its search path', async () => {
        const searchPaths: unknown[] = [];
        const saveSearchPath = async (db: SilentQueries) => {
          const { rows } = await db.silentArrays('SHOW search_path');
          searchPaths.push(rows[0][0]);
        };
        asMock(saveMigratedVersion).mockImplementationOnce(saveSearchPath);
        asMock(deleteMigratedVersion).mockImplementationOnce(saveSearchPath);
        const config = {
          ...testConfig,
          transaction: 'per-migration' as const,
          transactionSearchPath: 'schema',
        };

        arrange({ files: [files[0]], config });
        await act(migrate);
        arrange({ files: [files[0]], versions: ['0001'], config });
        await act(rollback);

        const { rows } = await adapter.arrays('SHOW search_path');
        expect(searchPaths).toEqual([rows[0][0], rows[0][0]]);
      });
    });

    describe('runMigration', () => {
      it('should start own transaction unless already in transaction', async () => {
        let isInTransaction = false;

        await runMigration(adapter, () => {
          change(async (db) => {
            isInTransaction = db.adapter.isInTransaction();
          });
        });

        expect(isInTransaction).toBe(true);
      });

      it('should run provided migration files', async () => {
        await runMigration(
          adapter,
          { log: true, logger: mockChangeLogger },
          async () => {
            await import(
              './mock-migrations/migrations/1001_migrate.test.file1' as never
            );
            await import(
              './mock-migrations/migrations/1002_migrate.test.file2' as never
            );
          },
        );

        expect(mockChangeLogger.log.mock.calls).toEqual([
          [expect.stringContaining(`SELECT 'test query 1'`)],
          [expect.stringContaining(`SELECT 'test query 2'`)],
        ]);
      });

      it('should run the same migration module more than once', async () => {
        let runs = 0;
        const load = mockImport(() => runs++);

        await runMigration(adapter, load);
        await runMigration(adapter, load);

        expect(runs).toBe(2);
      });

      it('should support config with `transactionSearchPath`', async () => {
        let searchPath: string | undefined;

        await runMigration(adapter, { transactionSearchPath: 'schema' }, () => {
          change(async (db) => {
            const {
              rows: [row],
            } = await db.query`SHOW search_path`;
            searchPath = row.search_path;
          });
        });

        expect(searchPath).toBe('schema');
      });
    });
  });
});
