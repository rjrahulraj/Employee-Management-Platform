import { describe, it, expect, beforeEach } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';
import { resetDb, prisma } from '../helpers/db.js';
import { createDepartment } from '../helpers/departmentsApi.js';

/**
 * Feature 06 schema change: departments.is_active and the case-insensitive
 * unique index on the name (FR5, FR6, AC4). No HTTP involved.
 */

const MIGRATIONS_DIR = fileURLToPath(new URL('../../prisma/migrations/', import.meta.url));

/** Migrations that existed before Feature 06. */
const PRE_FEATURE = ['20241201000000_init', '20261229073422_add_refresh_tokens'];

/** Splits a migration into statements, respecting quotes and dollar quoting. */
function statements(sql) {
  const tokens =
    sql.match(/--[^\n]*|\/\*[\s\S]*?\*\/|(\$\w*\$)[\s\S]*?\1|'(?:[^']|'')*'|"[^"]*"|;|[\s\S]/g) ??
    [];
  const result = [''];
  for (const token of tokens) {
    if (token === ';') result.push('');
    else if (!token.startsWith('--') && !token.startsWith('/*')) result[result.length - 1] += token;
  }
  return result.map((statement) => statement.trim()).filter(Boolean);
}

function migrationStatements(name) {
  return statements(readFileSync(join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8'));
}

describe('department schema', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('isActive default', () => {
    it('defaults to true for a department created through Prisma', async () => {
      const department = await createDepartment();

      expect(department.isActive).toBe(true);
    });

    it('defaults to true in the database itself', async () => {
      const [row] = await prisma.$queryRaw`
        INSERT INTO departments (name, updated_at) VALUES ('Raw Insert', now())
        RETURNING is_active`;

      expect(row.is_active).toBe(true);
    });

    it('marks departments that existed before the migration as active', async () => {
      const later = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !PRE_FEATURE.includes(entry.name))
        .map((entry) => entry.name)
        .sort();
      const rollback = new Error('rollback the replay');
      let rows;

      // Replays the migrations in a throwaway schema; the rollback removes it.
      const replay = prisma.$transaction(
        async (tx) => {
          const run = async (names) => {
            for (const statement of names.flatMap(migrationStatements)) {
              await tx.$executeRawUnsafe(statement);
            }
          };
          await tx.$executeRawUnsafe('CREATE SCHEMA migration_replay');
          await tx.$executeRawUnsafe('SET LOCAL search_path TO migration_replay');
          await run(PRE_FEATURE);
          await tx.$executeRawUnsafe(
            `INSERT INTO departments (name, updated_at) VALUES ('Legacy', now())`,
          );
          await run(later);
          rows = await tx.$queryRawUnsafe('SELECT name, is_active FROM departments');
          throw rollback;
        },
        { timeout: 10000 },
      );

      await expect(replay).rejects.toBe(rollback);
      expect(rows).toEqual([{ name: 'Legacy', is_active: true }]);
    });
  });

  describe('case-insensitive unique name', () => {
    it('has the unique index departments_name_lower_key on lower(name)', async () => {
      const rows = await prisma.$queryRaw`
        SELECT indexdef FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename = 'departments'
          AND indexname = 'departments_name_lower_key'`;

      expect(rows).toHaveLength(1);
      expect(rows[0].indexdef).toMatch(/^CREATE UNIQUE INDEX/);
      expect(rows[0].indexdef).toMatch(/lower\(/);
    });

    it.each(['engineering', 'ENGINEERING', 'eNgInEeRiNg'])(
      'rejects inserting %s next to Engineering',
      async (variant) => {
        await createDepartment({ name: 'Engineering' });

        await expect(createDepartment({ name: variant })).rejects.toMatchObject({ code: 'P2002' });
        expect(await prisma.department.count()).toBe(1);
      },
    );

    it('rejects renaming a department to a case variant of another', async () => {
      await createDepartment({ name: 'Engineering' });
      const other = await createDepartment({ name: 'Finance' });

      await expect(
        prisma.department.update({ where: { id: other.id }, data: { name: 'ENGINEERING' } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('allows changing the letter case of a department’s own name', async () => {
      const department = await createDepartment({ name: 'Engineering' });

      await expect(
        prisma.department.update({ where: { id: department.id }, data: { name: 'ENGINEERING' } }),
      ).resolves.toMatchObject({ name: 'ENGINEERING' });
    });
  });
});
