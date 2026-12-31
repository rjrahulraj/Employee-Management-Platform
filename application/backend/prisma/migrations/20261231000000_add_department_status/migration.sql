-- AlterTable
ALTER TABLE "departments" ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true;

-- Names are unique regardless of letter case. Prisma cannot express an index on
-- an expression, so this one is invisible to schema.prisma and lives only here.
CREATE UNIQUE INDEX "departments_name_lower_key" ON "departments" (lower(name));
