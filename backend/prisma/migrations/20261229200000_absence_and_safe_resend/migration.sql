-- Additive only: two new tables, nothing existing is changed.
CREATE TYPE "AbsenceStatus" AS ENUM ('WAITING', 'ALLOWED', 'REFUSED', 'TAKEN_BACK');

CREATE TABLE "AbsenceReport" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "AbsenceStatus" NOT NULL DEFAULT 'WAITING',
    "answer" TEXT,
    "answeredAt" TIMESTAMP(3),
    "answeredByUserId" INTEGER,
    "reportedByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AbsenceReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AbsenceReport_schoolId_status_idx" ON "AbsenceReport"("schoolId", "status");
CREATE INDEX "AbsenceReport_studentEnrollmentId_fromDate_idx" ON "AbsenceReport"("studentEnrollmentId", "fromDate");
ALTER TABLE "AbsenceReport" ADD CONSTRAINT "AbsenceReport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbsenceReport" ADD CONSTRAINT "AbsenceReport_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AbsenceReport" ADD CONSTRAINT "AbsenceReport_answeredByUserId_fkey" FOREIGN KEY ("answeredByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AbsenceReport" ADD CONSTRAINT "AbsenceReport_reportedByUserId_fkey" FOREIGN KEY ("reportedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "IdempotencyKey" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "resultId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdempotencyKey_userId_key_key" ON "IdempotencyKey"("userId", "key");
CREATE INDEX "IdempotencyKey_action_resultId_idx" ON "IdempotencyKey"("action", "resultId");
ALTER TABLE "IdempotencyKey" ADD CONSTRAINT "IdempotencyKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
