-- AlterTable
ALTER TABLE "HrEmployee" ADD COLUMN     "bankAccountNo" TEXT,
ADD COLUMN     "bankName" TEXT,
ADD COLUMN     "basicPay" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "conveyance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "da" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "employeeCode" TEXT,
ADD COLUMN     "employeeType" TEXT NOT NULL DEFAULT 'NON_TEACHING',
ADD COLUMN     "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "ifsc" TEXT,
ADD COLUMN     "otherAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "pan" TEXT,
ADD COLUMN     "pfApplicable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "uan" TEXT,
ADD COLUMN     "userId" INTEGER;

-- AlterTable
ALTER TABLE "LibraryIssue" ADD COLUMN     "borrowerType" TEXT NOT NULL DEFAULT 'STUDENT',
ADD COLUMN     "borrowerUserId" INTEGER,
ADD COLUMN     "copyId" INTEGER,
ADD COLUMN     "issuedById" INTEGER,
ADD COLUMN     "returnCondition" TEXT,
ALTER COLUMN "studentEnrollmentId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "LibraryItem" ADD COLUMN     "category" TEXT,
ADD COLUMN     "edition" TEXT,
ADD COLUMN     "language" TEXT,
ADD COLUMN     "publisher" TEXT,
ADD COLUMN     "shelfLocation" TEXT;

-- AlterTable
ALTER TABLE "PayrollItem" ADD COLUMN     "basic" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "bonus" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "conveyance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "da" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "daysInMonth" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "hra" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "lopDays" DECIMAL(5,1) NOT NULL DEFAULT 0,
ADD COLUMN     "otherAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "otherDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paidDays" DECIMAL(5,1) NOT NULL DEFAULT 30,
ADD COLUMN     "pfEmployee" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "pfEmployer" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "remarks" TEXT,
ADD COLUMN     "specialAllowance" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "PayrollRun" ADD COLUMN     "finalizedAt" TIMESTAMP(3),
ADD COLUMN     "paidAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LibraryCopy" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "accessionNumber" TEXT NOT NULL,
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryCopy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibrarySettings" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentLoanDays" INTEGER NOT NULL DEFAULT 14,
    "staffLoanDays" INTEGER NOT NULL DEFAULT 30,
    "studentMaxBooks" INTEGER NOT NULL DEFAULT 2,
    "staffMaxBooks" INTEGER NOT NULL DEFAULT 5,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibrarySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollSettings" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "pfEnabled" BOOLEAN NOT NULL DEFAULT true,
    "pfEmployeeRate" DECIMAL(5,2) NOT NULL DEFAULT 12,
    "pfEmployerRate" DECIMAL(5,2) NOT NULL DEFAULT 12,
    "pfWageCeiling" DECIMAL(12,2) NOT NULL DEFAULT 15000,
    "pfCapAtCeiling" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LibraryCopy_itemId_status_idx" ON "LibraryCopy"("itemId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryCopy_schoolId_accessionNumber_key" ON "LibraryCopy"("schoolId", "accessionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LibrarySettings_schoolId_key" ON "LibrarySettings"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSettings_schoolId_key" ON "PayrollSettings"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "HrEmployee_userId_key" ON "HrEmployee"("userId");

-- CreateIndex
CREATE INDEX "LibraryIssue_borrowerUserId_idx" ON "LibraryIssue"("borrowerUserId");

-- CreateIndex
CREATE INDEX "LibraryIssue_copyId_returnedAt_idx" ON "LibraryIssue"("copyId", "returnedAt");

-- CreateIndex
CREATE INDEX "LibraryItem_schoolId_title_idx" ON "LibraryItem"("schoolId", "title");

-- AddForeignKey
ALTER TABLE "LibraryCopy" ADD CONSTRAINT "LibraryCopy_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryCopy" ADD CONSTRAINT "LibraryCopy_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "LibraryItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryIssue" ADD CONSTRAINT "LibraryIssue_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "LibraryCopy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryIssue" ADD CONSTRAINT "LibraryIssue_borrowerUserId_fkey" FOREIGN KEY ("borrowerUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibrarySettings" ADD CONSTRAINT "LibrarySettings_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrEmployee" ADD CONSTRAINT "HrEmployee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollSettings" ADD CONSTRAINT "PayrollSettings_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "AttendanceSession_schoolId_academicYearId_classId_sectionId_att" RENAME TO "AttendanceSession_schoolId_academicYearId_classId_sectionId_key";


-- Backfill: one LibraryCopy per existing physical copy. The first (copies - available)
-- copies of each title are ISSUED (books already on loan), the rest AVAILABLE.
-- Accession numbers are "B<itemId>-<n>" so they are unique per school.
INSERT INTO "LibraryCopy" ("schoolId", "itemId", "accessionNumber", "condition", "status", "createdAt", "updatedAt")
SELECT i."schoolId", i."id", 'B' || i."id" || '-' || g.n, 'GOOD',
       CASE WHEN g.n <= GREATEST(i."copies" - i."available", 0) THEN 'ISSUED' ELSE 'AVAILABLE' END,
       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "LibraryItem" i
CROSS JOIN LATERAL generate_series(1, GREATEST(i."copies", 0)) AS g(n);

-- Link open loans to an issued copy of the same title (one copy per loan).
WITH open_loans AS (
  SELECT l."id", l."itemId", ROW_NUMBER() OVER (PARTITION BY l."itemId" ORDER BY l."issuedAt", l."id") AS rn
  FROM "LibraryIssue" l WHERE l."returnedAt" IS NULL AND l."copyId" IS NULL
), issued_copies AS (
  SELECT c."id", c."itemId", ROW_NUMBER() OVER (PARTITION BY c."itemId" ORDER BY c."id") AS rn
  FROM "LibraryCopy" c WHERE c."status" = 'ISSUED'
)
UPDATE "LibraryIssue" l SET "copyId" = ic."id"
FROM open_loans ol JOIN issued_copies ic ON ic."itemId" = ol."itemId" AND ic.rn = ol.rn
WHERE l."id" = ol."id";
