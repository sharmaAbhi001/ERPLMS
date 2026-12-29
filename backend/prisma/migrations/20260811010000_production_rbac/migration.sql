-- AlterTable Permission
ALTER TABLE "Permission" ADD COLUMN IF NOT EXISTS "module" TEXT NOT NULL DEFAULT 'general';
ALTER TABLE "Permission" ADD COLUMN IF NOT EXISTS "action" TEXT NOT NULL DEFAULT 'manage';
ALTER TABLE "Permission" ADD COLUMN IF NOT EXISTS "description" TEXT;

DO $$ BEGIN
  CREATE TYPE "PermissionScopeLevel" AS ENUM ('PLATFORM', 'ORGANIZATION', 'SCHOOL', 'SESSION');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Permission" ADD COLUMN IF NOT EXISTS "scopeLevel" "PermissionScopeLevel" NOT NULL DEFAULT 'SCHOOL';

-- Role: add scopeKey and flags, drop unique on roleCode if present
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "scopeKey" TEXT;
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "isDefault" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "appliesToSchoolDefaults" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Role" ADD COLUMN IF NOT EXISTS "sourceTemplateCode" TEXT;

UPDATE "Role" SET "scopeKey" = 'system:' || "roleCode" WHERE "scopeKey" IS NULL AND "isSystem" = true;
UPDATE "Role" SET "scopeKey" = 'legacy:' || "id" || ':' || "roleCode" WHERE "scopeKey" IS NULL;

ALTER TABLE "Role" ALTER COLUMN "scopeKey" SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE "Role" DROP CONSTRAINT IF EXISTS "Role_roleCode_key";
EXCEPTION WHEN undefined_object THEN null;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Role_scopeKey_key" ON "Role"("scopeKey");
CREATE INDEX IF NOT EXISTS "Role_organizationId_roleCode_idx" ON "Role"("organizationId", "roleCode");
CREATE INDEX IF NOT EXISTS "Role_schoolId_roleCode_idx" ON "Role"("schoolId", "roleCode");
CREATE INDEX IF NOT EXISTS "Role_roleCode_isSystem_idx" ON "Role"("roleCode", "isSystem");
CREATE INDEX IF NOT EXISTS "Permission_module_idx" ON "Permission"("module");
CREATE INDEX IF NOT EXISTS "Permission_scopeLevel_idx" ON "Permission"("scopeLevel");
