import { db, testDb, useTestDatabase } from 'test-utils';

describe('quoted column names in mutations', () => {
  const table = testDb(
    'probe',
    (t) => ({
      id: t.integer().primaryKey(),
      'quoted"key': t.text(),
      mapped: t.name('quoted"name').text().unique(),
    }),
    (t) => t.unique(['quoted"key', 'mapped'], { name: 'unique"key' }),
  );
  const single = (sql: ReturnType<typeof table.toSQL>) => {
    if ('batch' in sql) throw new Error('Expected a single SQL statement');
    return sql;
  };

  it('escapes column names in inserts and returned rows', () => {
    const sql = single(
      table.create({ id: 1, 'quoted"key': 'a', mapped: 'b' }).toSQL(),
    );
    expect(sql.text).toContain('("id", "quoted""key", "quoted""name")');
    expect(sql.text).toContain('"quoted""name" "mapped"');
    expect(sql.values).toEqual([1, 'a', 'b']);
  });

  it('escapes column names in updates and updateMany values', () => {
    const update = table.find(1).update({ 'quoted"key': 'a', mapped: 'b' });
    expect(single(update.toSQL()).text).toContain(
      '"quoted""key" = $1, "quoted""name" = $2',
    );

    const many = table.updateMany([{ id: 1, 'quoted"key': 'a', mapped: 'b' }]);
    expect(single(many.toSQL()).text).toContain(
      '"v"("id", "quoted""key", "quoted""name")',
    );
    expect(single(many.toSQL()).text).toContain(
      '"quoted""name" = "v"."quoted""name"',
    );
  });

  it('escapes conflict targets and merge columns', () => {
    const sql = single(
      table
        .insert({ id: 1, 'quoted"key': 'a', mapped: 'b' })
        .onConflict(['quoted"key', 'mapped'])
        .merge('mapped')
        .toSQL(),
    );
    expect(sql.text).toContain('ON CONFLICT ("quoted""key", "quoted""name")');
    expect(sql.text).toContain(
      'DO UPDATE SET "quoted""name" = excluded."quoted""name"',
    );

    const insert = table.insert({ id: 1, 'quoted"key': 'a', mapped: 'b' });
    expect(
      single(insert.onConflict('mapped').merge(['quoted"key']).toSQL()).text,
    ).toContain(
      'ON CONFLICT ("quoted""name") DO UPDATE SET "quoted""key" = excluded."quoted""key"',
    );
    expect(
      single(
        insert
          .onConflict({ constraint: 'unique"key' })
          .set({ mapped: 'c' })
          .toSQL(),
      ).text,
    ).toContain(
      'ON CONSTRAINT "unique""key" DO UPDATE SET "quoted""name" = $1',
    );
  });

  it('escapes mapped names and aliases when selecting all columns', () => {
    expect(single(table.selectAll().toSQL()).text).toContain(
      '"quoted""name" "mapped"',
    );
    const alias = testDb('probe', (t) => ({
      id: t.integer().primaryKey(),
      'app"key': t.name('db"key').text(),
    }));
    expect(single(alias.selectAll().toSQL()).text).toContain(
      '"db""key" "app""key"',
    );
  });
});

describe('quoted column names against PostgreSQL', () => {
  useTestDatabase();

  it('inserts, updates and merges quoted names', async () => {
    const table = testDb(
      'quoted_mutation_test',
      (t) => ({
        id: t.integer().primaryKey(),
        'quoted"key': t.text(),
        mapped: t.name('quoted"name').text(),
      }),
      undefined,
      { schema: () => 'pg_temp' },
    );
    await db.$query`CREATE TEMP TABLE "quoted_mutation_test" (id integer PRIMARY KEY, "quoted""key" text, "quoted""name" text)`;
    await table.create({ id: 1, 'quoted"key': 'a', mapped: 'b' });
    await table.find(1).update({ 'quoted"key': 'c', mapped: 'd' });
    await table.updateMany([{ id: 1, 'quoted"key': 'e', mapped: 'f' }]);
    await table
      .insert({ id: 1, 'quoted"key': 'g', mapped: 'h' })
      .onConflict('id')
      .merge('mapped');
    expect(await table.find(1)).toMatchObject({
      'quoted"key': 'e',
      mapped: 'h',
    });
  });
});
