-- AlterEnum
ALTER TYPE "StudentEnrollmentStatus" ADD VALUE 'PROMOTED';

-- CreateIndex
CREATE UNIQUE INDEX "StudentEnrollment_studentId_academicYearId_key" ON "StudentEnrollment"("studentId", "academicYearId");

-- DropIndex (covered by unique above)
DROP INDEX IF EXISTS "StudentEnrollment_studentId_academicYearId_idx";
