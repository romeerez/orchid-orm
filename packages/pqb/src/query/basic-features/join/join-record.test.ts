import { db, sql, testDb, UserData, useTestDatabase } from 'test-utils';
import { Query } from '../../query';
import { getSqlText } from '../../sql/sql';

describe('full record of a joined query', () => {
  useTestDatabase();
  const options = { schema: () => 'pg_temp' };
  const staff = testDb(
    'staff',
    (t) => ({ id: t.integer().primaryKey() }),
    undefined,
    options,
  );
  const employee = testDb(
    'employee',
    (t) => ({
      id: t.integer().primaryKey(),
      salary: t.decimal().select(false),
      name: t.text(),
    }),
    undefined,
    {
      ...options,
      computed: (q) => ({
        paid: q.computeAtRuntime(['salary'], (row) => row.salary !== '0'),
      }),
    },
  );
  const person = testDb(
    'person',
    (t) => ({
      id: t.integer().primaryKey(),
      birthdate: t.text().select(false),
      name: t.text(),
    }),
    undefined,
    {
      ...options,
      computed: (q) => ({
        year: q.computeAtRuntime(['birthdate'], (row) =>
          row.birthdate.slice(0, 4),
        ),
      }),
    },
  );
  const team = testDb(
    'team',
    (t) => ({
      id: t.integer().primaryKey(),
      budget: t.decimal(),
      stamp: t.timestampNoTZ(),
    }),
    undefined,
    options,
  );
  const sales = testDb(
    'sales',
    (t) => ({
      qty: t.integer().primaryKey(),
      amount: t.integer(),
    }),
    undefined,
    {
      ...options,
      computed: (q) => ({
        paid: q.computeAtRuntime(['amount'], (row) => row.amount > 0),
      }),
    },
  );
  const long = 'x'.repeat(64);
  const amount = sql`99::numeric`.type((t) => t.decimal());
  const first = () => team.as('t').min('stamp');

  beforeAll(async () => {
    await testDb.query`CREATE TEMP TABLE staff AS SELECT 1 AS id`;
    await testDb.query`CREATE TEMP TABLE employee AS SELECT 1 AS id, 777.70 AS salary, 'Ann' AS name`;
    await testDb.query`CREATE TEMP TABLE person AS SELECT 1 AS id, '1990-05-17' AS birthdate, 'Ann' AS name`;
    await testDb.query`CREATE TEMP TABLE team AS SELECT 1 AS id, 5.50 AS budget, timestamp '2020-01-02 03:04:05' AS stamp`;
    await testDb.query`CREATE TEMP TABLE sales AS SELECT 7 AS qty, 1 AS amount`;
  });

  it('should omit dependencies of a self join without changing the source query', async () => {
    const source = person.as('manager').select('id', 'year');
    const q = person
      .joinLateral(source, (q) => q.on('id', 'person.id'))
      .select('manager.*');
    expect(await q).toEqual([{ manager: { id: 1 } }]);
    expect(await source).toEqual([{ id: 1, year: '1990' }]);
    expect(await q).toEqual([{ manager: { id: 1 } }]);
  });

  it('should keep a dependency selected explicitly or under an alias', async () => {
    const source = person.select('id', 'year');
    expect(
      await staff.join(source.select('birthdate'), true).select('person.*'),
    ).toEqual([{ person: { id: 1, birthdate: '1990-05-17' } }]);
    expect(
      await staff
        .join(source.select({ dob: 'birthdate' }), true)
        .select('person.*'),
    ).toEqual([{ person: { id: 1, dob: '1990-05-17' } }]);
  });

  it('should keep a dependency that one of two joins with the same SQL selects', async () => {
    const hidden = person.select('id', 'year');
    const selected = person.select('id', 'birthdate');
    for (const [join1, join2] of [
      [hidden, selected],
      [selected, hidden],
    ]) {
      const q = staff
        .join(join1, 'id', 'staff.id')
        .join(join2, 'id', 'staff.id')
        .select('person.*');
      expect(await q).toEqual([{ person: { id: 1, birthdate: '1990-05-17' } }]);
    }
  });

  it('should join once when nested queries with the same SQL have different dependencies', async () => {
    const [hidden, selected] = (['year', 'birthdate'] as const).map((column) =>
      sales.join(person.select('id', column), true).select('person.*'),
    );
    const record = { person: { id: 1, birthdate: '1990-05-17' } };

    const joined = staff.join(hidden, true).join(selected, true);
    expect(await joined.select('sales.*')).toEqual([{ sales: record }]);
    expect(await joined.select('id')).toEqual([{ id: 1 }]);
    expect(
      await staff
        .joinLateral(hidden, (q) => q)
        .joinLateral(selected, (q) => q)
        .select('sales.*'),
    ).toEqual([{ sales: record }]);

    const [hidden2, selected2] = [hidden, selected].map((q) =>
      team.join(q, true).select('sales.*'),
    );
    expect(
      await staff.join(hidden2, true).join(selected2, true).select('team.*'),
    ).toEqual([{ team: { sales: record } }]);

    expect(
      await joined
        .updateFrom(team, true)
        .where({ id: 1 })
        .select('id')
        .update({ id: 1 }),
    ).toEqual([{ id: 1 }]);

    expect(await staff.join(hidden, true).select('sales.*')).toEqual([
      { sales: { person: { id: 1 } } },
    ]);
  });

  it('should handle each value separately when values of a relation share a join', async () => {
    await db.user.insert({
      ...UserData,
      posts: { create: [{ Title: 'title', Body: 'body' }] },
    });
    const hidden = person.select('id', 'year');
    const selected = person.select('id', 'birthdate');
    const full = { id: 1, birthdate: '1990-05-17' };

    const q = db.user.select({
      left: (q) => q.posts.join(hidden, true).get('person.*'),
      right: (q) => q.posts.join(selected, true).get('person.*'),
    });
    expect(getSqlText(q.toSQL()).match(/LATERAL/g)).toHaveLength(1);
    expect(await q).toEqual([{ left: { id: 1 }, right: full }]);

    expect(
      await db.user.select({
        left: (q) => q.posts.join(selected, true).get('person.*'),
        right: (q) => q.posts.join(hidden, true).get('person.*'),
      }),
    ).toEqual([{ left: full, right: { id: 1 } }]);
  });

  it('should keep a selected column when another query built from the same query hides it', async () => {
    await db.user.insert({
      ...UserData,
      posts: { create: [{ Title: 'title', Body: 'body' }] },
    });
    const hidden = person.select('id', 'year');
    const selected = person.select('id', 'birthdate');

    const base = db.user.select({
      title: (q) => q.posts.join(hidden, true).get('Title'),
    });
    const [q] = [selected, hidden].map((source) =>
      base.select({
        person: (q) => q.posts.join(source, true).get('person.*'),
      }),
    );
    const result = [{ person: { id: 1, birthdate: '1990-05-17' } }];
    expect(await q).toMatchObject(result);
    // the merged query must have the shared join only once
    expect(await base.merge(q)).toMatchObject(result);
  });

  it('should share a join of a relation when nested queries with the same SQL have different dependencies', async () => {
    await db.user.insert({
      ...UserData,
      posts: { create: [{ Title: 'title', Body: 'body' }] },
    });
    const [hidden, selected] = (['year', 'birthdate'] as const).map((column) =>
      sales.join(person.select('id', column), true).select('person.*'),
    );
    const record = { person: { id: 1, birthdate: '1990-05-17' } };

    expect(
      await db.user
        .select({ n: (q) => q.posts.join(hidden, true).count('Id') })
        .select({ n: (q) => q.posts.join(selected, true).count('*') }),
    ).toEqual([{ n: 1 }]);
    expect(
      await db.user.select({
        left: (q) => q.posts.join(hidden, true).get('sales.*'),
        right: (q) => q.posts.join(selected, true).get('sales.*'),
      }),
    ).toEqual([{ left: record, right: record }]);
  });

  it('should preserve explicit columns when relation arrays share a JSON source', async () => {
    await db.user.insert({
      ...UserData,
      posts: { create: [{ Title: 'title', Body: 'body' }] },
    });
    const hidden = person.select('id', 'year');
    const selected = person.select('id', 'birthdate');
    const full = [{ person: { id: 1, birthdate: '1990-05-17' } }];
    const base = db.user.select({
      left: (q) => q.posts.join(hidden, true).select('person.*'),
    });

    expect(await base).toEqual([{ left: [{ person: { id: 1 } }] }]);

    const both = base.select({
      right: (q) => q.posts.join(selected, true).select('person.*'),
    });
    expect(getSqlText(both.toSQL()).match(/LATERAL/g)).toHaveLength(1);
    expect(await both).toEqual([{ left: full, right: full }]);
    expect(await both.json()).toEqual([{ left: full, right: full }]);
    expect(await base.merge(both)).toEqual([{ left: full, right: full }]);

    expect(
      await db.user.select({
        left: (q) => q.posts.join(selected, true).select('person.*'),
        right: (q) => q.posts.join(hidden, true).select('person.*'),
      }),
    ).toEqual([{ left: full, right: full }]);
  });

  it("should keep an explicitly selected column when merging a query after `clear('join')`", async () => {
    await db.user.insert({
      ...UserData,
      posts: { create: [{ Title: 'title', Body: 'body' }] },
    });
    const hidden = person.select('id', 'year');
    const selected = person.select('id', 'birthdate');
    const build = () =>
      db.user.joinLateral('posts', (q) => q.join(hidden, true).get('person.*'));

    const result = await build()
      .merge(build().clear('join'))
      .select({
        posts: (q) => q.posts.join(selected, true).get('person.*'),
      })
      .json();
    expect(result).toEqual([{ posts: { id: 1, birthdate: '1990-05-17' } }]);
  });

  it('should not omit a column from the record of another join when a lateral join is renamed', async () => {
    const q = staff
      .as('p')
      .as('p')
      .as('s')
      .joinLateral(person.select('id', 'year').as('p'), (q) => q)
      .join(person.as('p').select('name', 'birthdate'), true)
      .select('p.*');
    expect(await q).toEqual([{ p: { name: 'Ann', birthdate: '1990-05-17' } }]);
  });

  it('should remove only the generated name after both selections have been merged', async () => {
    const source = person.select('id', 'year', { birthdate: 'name' } as const);
    const q = staff
      .join(source, (q) => q.select({ birthdate2: 'staff.id' } as const))
      .select('person.*');
    expect(await q).toEqual([
      { person: { id: 1, birthdate: 'Ann', birthdate2: 1 } },
    ]);
  });

  it('should omit a dependency of a table joined inside a callback', async () => {
    const q = staff
      .join(sales.select('qty'), (q) =>
        q.join(person, true).select('person.name', 'person.year'),
      )
      .select('sales.*');
    expect(await q).toEqual([{ sales: { qty: 7, name: 'Ann' } }]);
  });

  it('should build the same record inside `whereExists` when the query joins a table with the same name', async () => {
    const source = staff
      .join(person.select('id', 'year'), true)
      .select('id', 'person.*');
    const exists = sales.join(source.as('s'), true)
      .whereSql`"s"."person"::jsonb = "u"."person"::jsonb`;
    const q = staff
      .from(source.as('u'))
      .join(sales, true)
      .join(team, true)
      .whereExists(exists, true)
      .select('id');
    expect(await q).toEqual([{ id: 1 }]);
  });

  it('should check the original record in `where`', async () => {
    const q = staff
      .leftJoin(person.select('id', 'year'), 'id', 'staff.id')
      .where((q) => q.get('person.*').not(null))
      .select('id');
    expect(getSqlText(q.toSQL())).toContain(
      'WHERE row_to_json("person".*) IS NOT NULL',
    );
    expect(await q).toEqual([{ id: 1 }]);
  });

  it('should distinguish a record containing only a dependency from a missing record', async () => {
    const one = person.select('year');
    expect(await staff.leftJoin(one, true).select('person.*')).toEqual([
      { person: {} },
    ]);
    expect(
      await staff.leftJoin(one.where({ id: 0 }), true).select('person.*'),
    ).toEqual([{ person: null }]);
  });

  it('should follow a pass-through source and matching set operations', async () => {
    const source = person.select('id', 'year');
    const all = person.from(source).select('*');
    expect(
      await staff.join(all.unionAll(all).as('u'), true).select('u.*'),
    ).toEqual([{ u: { id: 1 } }, { u: { id: 1 } }]);
  });

  it('should omit dependencies of a union that a callback returns', async () => {
    const source = person.select('id', 'year');
    const q = staff
      .join(person.select('id'), () => source.union(source))
      .select('person.*');
    expect(await q).toEqual([{ person: { id: 1 } }]);
  });

  it('should support a table with the name of the function that reads the record', async () => {
    const q = staff
      .join(person.select('id', 'year').as('json_each'), true)
      .select('json_each.*');
    expect(await q).toEqual([{ json_each: { id: 1 } }]);
  });

  it('should keep the columns of the main table when an `update` has nothing to set', async () => {
    const source = sales.as('s');
    const q = sales
      .updateFrom(source.select('qty', 'amount'), true)
      .join(source.select('qty', 'paid'), true)
      .select('s.*')
      .as('s')
      .set({});
    expect(await q).toEqual([{ s: { qty: 7, amount: 1 } }]);

    const value = sales
      .join(source.select('qty', 'paid'), true)
      .get('s.*')
      .as('s')
      .where({ qty: 7 })
      .update({});
    expect(await value).toEqual({ qty: 7, amount: 1 });
  });

  it('should keep the columns of the VALUES row when `updateMany` uses the alias of a join', async () => {
    const q = sales
      .join(sales.as('v').select('qty', 'paid'), true)
      .select('v.*')
      .updateMany([{ qty: 7, amount: 1 }]);
    expect(await q).toEqual([{ v: { qty: 7, amount: 1 } }]);
  });

  it('should preserve nested json including a NUL and literal escapes', async () => {
    const data = { value: '\0', nested: ['\\u005Cu', '\\u0000', null] };
    const key = 'control\x01';
    const source = person.select('id', 'year', {
      [key]: 'name',
      data: sql`${JSON.stringify(data)}::text::json`.type((t) => t.jsonText()),
    });
    const q = staff.join(source, true).select('person.*');
    expect(await q).toEqual([{ person: { id: 1, [key]: 'Ann', data } }]);
  });

  it('should keep the last of two different values with the same key', async () => {
    const source = person
      .select('id', 'year')
      .select({ id: sql`5`.type((t) => t.integer()) });
    expect(await staff.join(source, true).select('person.*')).toEqual([
      { person: { id: 5 } },
    ]);
  });

  it('should preserve a repeated name supplied by an unknown star', async () => {
    const source = (testDb('person', undefined, undefined, options) as Query)
      .join(person.as('p'), true)
      .select('*', 'p.year');
    const q = staff.join(source, true).select('person.*');
    expect(await q).toEqual([
      { person: { id: 1, name: 'Ann', birthdate: '1990-05-17' } },
    ]);
  });

  it('should keep numeric precision when the dependency itself needs a cast', async () => {
    const source = employee.select('id', 'paid', {
      large: sql`9007199254740993::bigint`.type((t) => t.bigint()),
    });
    const q = staff.join(source, true).select('employee.*');
    expect(await q).toEqual([
      { employee: { id: 1, large: '9007199254740993' } },
    ]);
  });

  it('should also remove dependencies inside json and when the record has an alias', async () => {
    const q = staff
      .with('u', person.select('id', 'year'))
      .join('u', true)
      .select({ member: 'u.*' });
    expect(await q).toEqual([{ member: { id: 1 } }]);
    expect(await q.json()).toEqual([{ member: { id: 1 } }]);
  });

  it('should use the current joins when they are changed after `get`', async () => {
    const source = sales.as('s');
    const q = sales.join(source.select('qty', 'paid'), true).get('s.*');
    expect(await q).toEqual({ qty: 7 });

    const cleared = q.clear('join');
    expect(await cleared.as('s')).toEqual({ qty: 7, amount: 1 });

    const replaced = cleared.join(source.select('qty', 'amount'), true);
    expect(await replaced).toEqual({ qty: 7, amount: 1 });
    expect(await replaced.json()).toEqual({
      row_to_json: { qty: 7, amount: 1 },
    });

    // `amount` is the name of another column in the shape of the first join
    const renamed = testDb(
      'sales',
      (t) => ({ amount: t.name('qty').integer().primaryKey() }),
      undefined,
      options,
    );
    const replacedMappedJoin = sales
      .join(renamed.as('s'), true)
      .get('s.*')
      .clear('join')
      .join(source.select('qty', 'paid'), true);
    expect(await replacedMappedJoin).toEqual({ amount: 7 });
  });

  it.each(['join', 'leftJoin'] as const)(
    'should keep a column that has the key of a dependency when the CTE of `%s` is replaced',
    async (join) => {
      const visible = sales.select({
        amount: sql`"sales"."qty"`.type((t) => t.name('qty').integer()),
      });
      const q = staff.with('s', { columns: ['qty'] }, visible)[join]('s', true);
      const hidden = sales.select('qty', 'paid');
      const withHidden = staff.with('s', hidden);

      const record = { amount: 7 };
      expect(await q.select('s.*').clear('with').with('s', hidden)).toEqual([
        { s: record },
      ]);
      expect(await q.get('s.*').clear('with').with('s', hidden)).toEqual(
        record,
      );
      expect(await withHidden.merge(q.clear('with')).get('s.*')).toEqual(
        record,
      );
      expect(
        await withHidden[join]('s', true).merge(
          q.get('s.*').clear('with', 'join'),
        ),
      ).toEqual(record);

      expect(await withHidden[join]('s', true).select('s.*')).toEqual([
        { s: { qty: 7 } },
      ]);
    },
  );

  it('should keep a column whose quoted name in SQL starts with the quoted name of a dependency', async () => {
    const name = 'amount"total';
    const renamed = testDb(
      'sales',
      (t) => ({ amount: t.name(name).integer().primaryKey() }),
      undefined,
      options,
    );
    const q = staff
      .join(renamed.as('s'), true)
      .get('s.*')
      .clear('join')
      .join(
        sales
          .as('s')
          .select({ [name]: 'qty' })
          .select('paid'),
        true,
      );
    expect(await q).toEqual({ amount: 7 });
  });

  it('should keep a value of `selectSql` when the current source has a dependency with the same key', async () => {
    const total = testDb(
      'sales',
      (t) => ({
        qty: t.integer().primaryKey(),
        amount: t
          .integer()
          .selectSql(
            () => sql`(SELECT "s"."amount" FROM (VALUES (42)) "s"("amount"))`,
          ),
      }),
      undefined,
      options,
    )
      .as('s')
      .select('qty', 'amount');
    const source = sales.as('s').select('qty', 'paid');
    const record = { qty: 7, amount: 42 };

    expect(
      await staff.join(total, true).get('s.*').clear('join').join(source, true),
    ).toEqual(record);
    expect(
      await staff
        .with('s', total)
        .join('s', true)
        .get('s.*')
        .clear('with')
        .with('s', source),
    ).toEqual(record);
  });

  it('should omit dependencies of a recursive CTE', async () => {
    const base = sales.select('qty', 'paid');
    const q = staff
      .withRecursive('p', base, (q) =>
        base.join(q.from('p').as('p'), 'qty', 'amount'),
      )
      .join('p', true)
      .select('p.*');
    expect(await q).toEqual([{ p: { qty: 7 } }]);
  });

  it('should keep the name that PostgreSQL gives to a record without an alias', async () => {
    const q1 = staff.join(person.select('id', 'year'), true).get('person.*');
    expect(await q1.json()).toEqual({ row_to_json: { id: 1 } });

    const q2 = staff
      .join(employee.select('id', 'paid'), true)
      .get('employee.*');
    expect(await q2.json()).toEqual({ json_build_object: { id: 1 } });

    // PostgreSQL functions accept up to 100 arguments, so a wide record uses another function
    for (const [count, name] of [
      [48, 'json_build_object'],
      [49, 'json_object_agg'],
    ] as const) {
      const aliases: Record<string, 'id'> = {};
      for (let i = 0; i < count; i++) aliases[`id${i}`] = 'id';
      const q = staff
        .join(employee.select('id', 'paid', aliases), true)
        .get('employee.*');
      expect(await q.json()).toEqual({ [name]: expect.any(Object) });
    }
  });

  it('should not add a CTE column that was renamed over a hidden value', async () => {
    const q = staff
      .with(
        'e',
        { columns: true },
        employee.select('id', 'paid', {
          salary: sql`'hidden'::text`.type((t) => t.text()),
        }),
      )
      .join('e', true)
      .select('e.*');
    expect(await q).toEqual([{ e: { id: 1, salary: 'hidden' } }]);
  });

  it('should not hide a missing column error and expose the dependency under a different key', async () => {
    const q = staff
      .with(
        'e',
        { columns: ['id', 'other', 'salary2'] },
        employee.select('id', 'paid', { salary2: 'id' } as const),
      )
      .join('e', true)
      .select('e.*');
    // salary2 now refers to the stored salary. Dropping the original
    // reference to e.salary would silently return it to the caller.
    await expect(q).rejects.toThrow('column e.salary does not exist');
  });

  it('should keep repeated columns from a wrapped star without referring to them by name', async () => {
    const source = testDb
      .from(sales.select('qty', 'qty', 'amount'))
      .as('s')
      .join(sales, true)
      .select('*', 'sales.paid', { amount });
    expect(await staff.join(source, true).select('s.*')).toEqual([
      { s: { qty: 7, amount: 99 } },
    ]);
  });

  it('should keep the types of CTE columns when an alias takes the name of a decimal', async () => {
    const q = staff
      .with(
        's',
        { columns: ['amount', 'total'] },
        sales.select('qty', 'paid', { amount }),
      )
      .join('s', true)
      .select('s.*');
    expect(await q).toEqual([{ s: { amount: 7, total: 99 } }]);
  });

  it('should leave a visible column renamed to the name of a dependency alone', async () => {
    const q = staff
      .with(
        's',
        { columns: ['birthdate', 'hidden'] },
        person.select('id', 'year'),
      )
      .join('s', true)
      .select('s.*');
    expect(await q).toEqual([{ s: { birthdate: 1, hidden: '1990-05-17' } }]);
  });

  it('should keep a long key and the original timestamp format after a partial CTE rename', async () => {
    const q = staff
      .with(
        'u',
        { columns: ['id'] },
        person.select('id', 'year', { [long]: amount, first }),
      )
      .join('u', true)
      .select('u.*');
    expect(await q).toEqual([
      { u: { id: 1, [long]: '99', first: '2020-01-02 03:04:05' } },
    ]);
  });

  it('should keep the callback record intact for an unknown star without a computed column', async () => {
    const unknown = testDb('staff', undefined, undefined, options) as Query;
    const q = team
      .join(unknown.select('*'), (q) =>
        q.select({ [long]: 'team.budget', first } as const),
      )
      .select('staff.*');
    expect(await q).toEqual([
      { staff: { [long]: '5.50', first: '2020-01-02 03:04:05' } },
    ]);
  });
});
