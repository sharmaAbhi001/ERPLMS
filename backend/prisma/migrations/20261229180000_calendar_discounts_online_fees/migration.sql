-- CreateEnum
CREATE TYPE "CalendarEventType" AS ENUM ('HOLIDAY', 'EXAM', 'MEETING', 'EVENT');

-- CreateEnum
CREATE TYPE "LateFeeKind" AS ENUM ('ONCE', 'PER_DAY');

-- CreateEnum
CREATE TYPE "DiscountKind" AS ENUM ('SIBLING', 'SCHOLARSHIP', 'OTHER');

-- CreateEnum
CREATE TYPE "DiscountValueType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "OnlineFeePaymentStatus" AS ENUM ('CREATED', 'PAID');

-- CreateTable
CREATE TABLE "TeacherSubject" (
    "teacherId" INTEGER NOT NULL,
    "subjectId" INTEGER NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherSubject_pkey" PRIMARY KEY ("teacherId","subjectId")
);

-- CreateTable
CREATE TABLE "CalendarEvent" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "academicYearId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "type" "CalendarEventType" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CalendarEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LateFeeRule" (
    "schoolId" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "kind" "LateFeeKind" NOT NULL DEFAULT 'ONCE',
    "amount" DECIMAL(12,2) NOT NULL,
    "graceDays" INTEGER NOT NULL DEFAULT 0,
    "maxAmount" DECIMAL(12,2),
    "startsOn" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LateFeeRule_pkey" PRIMARY KEY ("schoolId")
);

-- CreateTable
CREATE TABLE "LateFeeCharge" (
    "feeDueId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "waivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LateFeeCharge_pkey" PRIMARY KEY ("feeDueId")
);

-- CreateTable
CREATE TABLE "DiscountRule" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "DiscountKind" NOT NULL,
    "valueType" "DiscountValueType" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "feeTypes" "FeeLineType"[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscountRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentDiscount" (
    "id" SERIAL NOT NULL,
    "discountRuleId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "grantedByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDiscount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentDiscountLine" (
    "studentDiscountId" INTEGER NOT NULL,
    "feeDueId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "StudentDiscountLine_pkey" PRIMARY KEY ("studentDiscountId","feeDueId")
);

-- CreateTable
CREATE TABLE "SchoolPaymentAccount" (
    "schoolId" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "keyId" TEXT NOT NULL,
    "keySecretEnc" TEXT NOT NULL,
    "webhookSecretEnc" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolPaymentAccount_pkey" PRIMARY KEY ("schoolId")
);

-- CreateTable
CREATE TABLE "OnlineFeePayment" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "examOnly" BOOLEAN NOT NULL DEFAULT false,
    "status" "OnlineFeePaymentStatus" NOT NULL DEFAULT 'CREATED',
    "orderId" TEXT NOT NULL,
    "providerPaymentId" TEXT,
    "feePaymentId" INTEGER,
    "startedByUserId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnlineFeePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherSubject_schoolId_subjectId_idx" ON "TeacherSubject"("schoolId", "subjectId");

-- CreateIndex
CREATE INDEX "CalendarEvent_schoolId_academicYearId_startDate_idx" ON "CalendarEvent"("schoolId", "academicYearId", "startDate");

-- CreateIndex
CREATE INDEX "DiscountRule_schoolId_idx" ON "DiscountRule"("schoolId");

-- CreateIndex
CREATE INDEX "StudentDiscount_studentEnrollmentId_idx" ON "StudentDiscount"("studentEnrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentDiscount_discountRuleId_studentEnrollmentId_key" ON "StudentDiscount"("discountRuleId", "studentEnrollmentId");

-- CreateIndex
CREATE INDEX "StudentDiscountLine_feeDueId_idx" ON "StudentDiscountLine"("feeDueId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineFeePayment_orderId_key" ON "OnlineFeePayment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineFeePayment_providerPaymentId_key" ON "OnlineFeePayment"("providerPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "OnlineFeePayment_feePaymentId_key" ON "OnlineFeePayment"("feePaymentId");

-- CreateIndex
CREATE INDEX "OnlineFeePayment_schoolId_createdAt_idx" ON "OnlineFeePayment"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "OnlineFeePayment_studentEnrollmentId_idx" ON "OnlineFeePayment"("studentEnrollmentId");

-- AddForeignKey
ALTER TABLE "TeacherSubject" ADD CONSTRAINT "TeacherSubject_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherSubject" ADD CONSTRAINT "TeacherSubject_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherSubject" ADD CONSTRAINT "TeacherSubject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarEvent" ADD CONSTRAINT "CalendarEvent_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateFeeRule" ADD CONSTRAINT "LateFeeRule_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LateFeeCharge" ADD CONSTRAINT "LateFeeCharge_feeDueId_fkey" FOREIGN KEY ("feeDueId") REFERENCES "FeeDue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscountRule" ADD CONSTRAINT "DiscountRule_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscount" ADD CONSTRAINT "StudentDiscount_discountRuleId_fkey" FOREIGN KEY ("discountRuleId") REFERENCES "DiscountRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscount" ADD CONSTRAINT "StudentDiscount_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscountLine" ADD CONSTRAINT "StudentDiscountLine_studentDiscountId_fkey" FOREIGN KEY ("studentDiscountId") REFERENCES "StudentDiscount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentDiscountLine" ADD CONSTRAINT "StudentDiscountLine_feeDueId_fkey" FOREIGN KEY ("feeDueId") REFERENCES "FeeDue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolPaymentAccount" ADD CONSTRAINT "SchoolPaymentAccount_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineFeePayment" ADD CONSTRAINT "OnlineFeePayment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineFeePayment" ADD CONSTRAINT "OnlineFeePayment_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OnlineFeePayment" ADD CONSTRAINT "OnlineFeePayment_feePaymentId_fkey" FOREIGN KEY ("feePaymentId") REFERENCES "FeePayment"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Start each teacher with the subjects they already teach in a class.
INSERT INTO "TeacherSubject" ("teacherId", "subjectId", "schoolId")
SELECT DISTINCT a."teacherId", a."subjectId", a."schoolId"
FROM "TeacherSubjectAssignment" a
ON CONFLICT DO NOTHING;
