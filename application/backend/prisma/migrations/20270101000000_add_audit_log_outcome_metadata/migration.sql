-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'FAILURE');

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN "metadata" JSONB,
ADD COLUMN "outcome" "AuditOutcome" NOT NULL DEFAULT 'SUCCESS',
ALTER COLUMN "entity_id" DROP NOT NULL;
