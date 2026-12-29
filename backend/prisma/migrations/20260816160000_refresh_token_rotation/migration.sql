-- Refresh-token rotation: token family + previous-hash grace window.
ALTER TABLE "Session" ADD COLUMN "familyId" TEXT;
UPDATE "Session" SET "familyId" = gen_random_uuid()::text WHERE "familyId" IS NULL;
ALTER TABLE "Session" ALTER COLUMN "familyId" SET NOT NULL;

ALTER TABLE "Session" ADD COLUMN "previousRefreshTokenHash" TEXT;
ALTER TABLE "Session" ADD COLUMN "previousTokenExpiresAt" TIMESTAMP(3);

CREATE INDEX "Session_familyId_idx" ON "Session"("familyId");
