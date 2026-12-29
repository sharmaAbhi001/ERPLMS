-- CreateEnum
CREATE TYPE "ReceiptPrintFormat" AS ENUM ('THERMAL_80', 'A4', 'A4_HALF');

-- AlterTable
ALTER TABLE "School" ADD COLUMN "receiptSeq" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "School" ADD COLUMN "receiptPrintFormat" "ReceiptPrintFormat" NOT NULL DEFAULT 'THERMAL_80';
ALTER TABLE "School" ADD COLUMN "receiptCopies" INTEGER NOT NULL DEFAULT 1;

-- Seed receiptSeq from existing receipt numbers so new payments do not collide.
UPDATE "School" s
SET "receiptSeq" = COALESCE((
  SELECT MAX(
    CASE
      WHEN fp."receiptNumber" ~ ('^RCP-' || s.id::text || '-[0-9]{4}-[0-9]+$')
      THEN CAST(split_part(fp."receiptNumber", '-', 4) AS INTEGER)
      ELSE 0
    END
  )
  FROM "FeePayment" fp
  WHERE fp."schoolId" = s.id
), 0);
