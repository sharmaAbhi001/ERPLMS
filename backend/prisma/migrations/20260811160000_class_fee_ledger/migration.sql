-- CreateEnum
CREATE TYPE "FeeLineType" AS ENUM ('TUITION', 'ANNUAL', 'EXAM', 'OTHER');

-- CreateEnum
CREATE TYPE "FeeFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'ANNUAL');

-- CreateEnum
CREATE TYPE "FeeDueStatus" AS ENUM ('PENDING', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "ClassFeeStructure" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "academicYearId" INTEGER NOT NULL,
    "classId" INTEGER NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Default',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassFeeStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassFeeLine" (
    "id" SERIAL NOT NULL,
    "classFeeStructureId" INTEGER NOT NULL,
    "feeLineType" "FeeLineType" NOT NULL,
    "label" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "frequency" "FeeFrequency" NOT NULL DEFAULT 'ANNUAL',
    "priority" INTEGER NOT NULL DEFAULT 100,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassFeeLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentFeeAssignment" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "classFeeStructureId" INTEGER NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentFeeAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeDue" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "classFeeLineId" INTEGER NOT NULL,
    "feeLineType" "FeeLineType" NOT NULL,
    "periodKey" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "amountDue" DECIMAL(12,2) NOT NULL,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "FeeDueStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeDue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeePayment" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentEnrollmentId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "unappliedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "modeOfPayment" "ModeOfPayment" NOT NULL DEFAULT 'CASH',
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "examOnly" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeePaymentAllocation" (
    "id" SERIAL NOT NULL,
    "feePaymentId" INTEGER NOT NULL,
    "feeDueId" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeePaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassFeeStructure_schoolId_academicYearId_idx" ON "ClassFeeStructure"("schoolId", "academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassFeeStructure_academicYearId_classId_key" ON "ClassFeeStructure"("academicYearId", "classId");

-- CreateIndex
CREATE INDEX "ClassFeeLine_classFeeStructureId_idx" ON "ClassFeeLine"("classFeeStructureId");

-- CreateIndex
CREATE INDEX "StudentFeeAssignment_schoolId_classFeeStructureId_idx" ON "StudentFeeAssignment"("schoolId", "classFeeStructureId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentFeeAssignment_studentEnrollmentId_key" ON "StudentFeeAssignment"("studentEnrollmentId");

-- CreateIndex
CREATE INDEX "FeeDue_schoolId_studentEnrollmentId_idx" ON "FeeDue"("schoolId", "studentEnrollmentId");

-- CreateIndex
CREATE INDEX "FeeDue_studentEnrollmentId_feeLineType_status_idx" ON "FeeDue"("studentEnrollmentId", "feeLineType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FeeDue_studentEnrollmentId_classFeeLineId_periodKey_key" ON "FeeDue"("studentEnrollmentId", "classFeeLineId", "periodKey");

-- CreateIndex
CREATE INDEX "FeePayment_studentEnrollmentId_idx" ON "FeePayment"("studentEnrollmentId");

-- CreateIndex
CREATE INDEX "FeePayment_schoolId_paidAt_idx" ON "FeePayment"("schoolId", "paidAt");

-- CreateIndex
CREATE INDEX "FeePaymentAllocation_feePaymentId_idx" ON "FeePaymentAllocation"("feePaymentId");

-- CreateIndex
CREATE INDEX "FeePaymentAllocation_feeDueId_idx" ON "FeePaymentAllocation"("feeDueId");

-- AddForeignKey
ALTER TABLE "ClassFeeStructure" ADD CONSTRAINT "ClassFeeStructure_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassFeeStructure" ADD CONSTRAINT "ClassFeeStructure_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassFeeStructure" ADD CONSTRAINT "ClassFeeStructure_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassFeeLine" ADD CONSTRAINT "ClassFeeLine_classFeeStructureId_fkey" FOREIGN KEY ("classFeeStructureId") REFERENCES "ClassFeeStructure"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFeeAssignment" ADD CONSTRAINT "StudentFeeAssignment_classFeeStructureId_fkey" FOREIGN KEY ("classFeeStructureId") REFERENCES "ClassFeeStructure"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeDue" ADD CONSTRAINT "FeeDue_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeDue" ADD CONSTRAINT "FeeDue_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeDue" ADD CONSTRAINT "FeeDue_classFeeLineId_fkey" FOREIGN KEY ("classFeeLineId") REFERENCES "ClassFeeLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_studentEnrollmentId_fkey" FOREIGN KEY ("studentEnrollmentId") REFERENCES "StudentEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePaymentAllocation" ADD CONSTRAINT "FeePaymentAllocation_feePaymentId_fkey" FOREIGN KEY ("feePaymentId") REFERENCES "FeePayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePaymentAllocation" ADD CONSTRAINT "FeePaymentAllocation_feeDueId_fkey" FOREIGN KEY ("feeDueId") REFERENCES "FeeDue"("id") ON DELETE CASCADE ON UPDATE CASCADE;
