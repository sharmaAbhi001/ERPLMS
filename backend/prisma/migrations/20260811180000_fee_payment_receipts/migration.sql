-- AlterTable
ALTER TABLE "FeePayment" ADD COLUMN "receiptNumber" TEXT;
ALTER TABLE "FeePayment" ADD COLUMN "paidByName" TEXT;
ALTER TABLE "FeePayment" ADD COLUMN "referenceNo" TEXT;
ALTER TABLE "FeePayment" ADD COLUMN "collectedByUserId" INTEGER;

-- Backfill receipt numbers for any existing rows
UPDATE "FeePayment"
SET "receiptNumber" = 'RCP-' || "schoolId" || '-' || EXTRACT(YEAR FROM "paidAt")::TEXT || '-' || LPAD("id"::TEXT, 6, '0')
WHERE "receiptNumber" IS NULL;

ALTER TABLE "FeePayment" ALTER COLUMN "receiptNumber" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "FeePayment_schoolId_receiptNumber_key" ON "FeePayment"("schoolId", "receiptNumber");

-- CreateIndex
CREATE INDEX "FeePayment_collectedByUserId_idx" ON "FeePayment"("collectedByUserId");

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_collectedByUserId_fkey" FOREIGN KEY ("collectedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
