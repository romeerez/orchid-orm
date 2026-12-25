import { db, useTestDatabase } from 'test-utils';
import { orchidORMWithAdapter } from '../../orm-instance/orm-instance';
import { createTableFactory } from '../../orm-table/table';

describe('quoted relation columns', () => {
  useTestDatabase();

  it('creates and connects a relation with a quoted primary key', async () => {
    const { defineTable } = createTableFactory();
    const Parent = defineTable(
      'quoted_parent_test',
      { schema: 'pg_temp' },
      (t) => ({
        'parent"key': t.name('parent"db').integer().primaryKey(),
        name: t.text(),
      }),
    );
    const Child = defineTable(
      'quoted_child_test',
      { schema: 'pg_temp' },
      (t) => ({
        id: t.identity().primaryKey(),
        parentId: t.name('parent_id').integer(),
      }),
    ).relations((t) => ({
      parent: t('parentId')
        .belongsTo(() => Parent('parent"key'))
        .required(),
    }));
    const orm = orchidORMWithAdapter(
      { db: db.$qb },
      { parent: Parent, child: Child },
    );

    await db.$query`CREATE TEMP TABLE "quoted_parent_test" ("parent""db" integer PRIMARY KEY, name text NOT NULL)`;
    await db.$query`CREATE TEMP TABLE "quoted_child_test" (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, parent_id integer NOT NULL REFERENCES "quoted_parent_test" ("parent""db"))`;

    const created = await orm.child.create({
      parent: { create: { 'parent"key': 1, name: 'first' } },
    });
    const connected = await orm.child.create({
      parent: { connect: { 'parent"key': 1 } },
    });
    expect(created.parentId).toBe(1);
    expect(connected.parentId).toBe(1);
  });
});
