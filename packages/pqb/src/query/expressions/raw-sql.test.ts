import { sql } from 'test-utils';
import { rawSqlToCode } from './raw-sql';

describe('raw sql', () => {
  it('should support unsafe expressions', () => {
    const res = sql`value = ${sql.unsafe(123)}`;
    const values: unknown[] = [];

    expect(res.makeSQL({ values })).toBe('value = 123');
    expect(values).toEqual([]);
  });

  describe('rawSqlToCode', () => {
    it('should escape SQL for a template literal', () => {
      const escaped = "t.sql`a ~ '^\\\\d+$' AND b = '\\`\\${x}'`";

      expect(rawSqlToCode(sql`a ~ '^\\d+$' AND b = '\`\${x}'`, 't')).toBe(
        escaped,
      );
      expect(
        rawSqlToCode(sql({ raw: "a ~ '^\\d+$' AND b = '`${x}'" }), 't'),
      ).toBe(escaped);
    });

    it('should escape SQL around interpolations', () => {
      const code = rawSqlToCode(sql`'\\a' || ${1} || '\\b'`, 't');

      expect(code).toBe("t.sql`'\\\\a' || ${1} || '\\\\b'`");
    });

    it('should escape raw SQL with values', () => {
      const code = rawSqlToCode(
        sql({ raw: "a ~ '^\\d+' AND b = $b" }).values({ b: 1 }),
        'db',
      );

      expect(code).toBe(
        `db.sql({ raw: 'a ~ \\'^\\\\d+\\' AND b = $b' }).values({"b":1})`,
      );
    });
  });
});
