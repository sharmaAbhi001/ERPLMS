-- Board (external) examination results: Class 10 / Class 12 marksheets declared by
-- CBSE / ICSE / a state board. The school records them once the board publishes; they
-- are not derived from the in-school exam engine.

CREATE TYPE "BoardLevel" AS ENUM ('CLASS_10', 'CLASS_12');
CREATE TYPE "BoardResultStatus" AS ENUM ('PASS', 'FAIL', 'COMPARTMENT', 'AWAITED');

CREATE TABLE "BoardResult" (
    "id" SERIAL NOT NULL,
    "schoolId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "boardName" TEXT NOT NULL,
    "boardLevel" "BoardLevel" NOT NULL,
    "stream" TEXT,
    "examYear" INTEGER NOT NULL,
    "rollNumber" TEXT NOT NULL,
    "registrationNumber" TEXT,
    "subjects" JSONB NOT NULL,
    "totalMarks" DECIMAL(12,2) NOT NULL,
    "obtainedMarks" DECIMAL(12,2) NOT NULL,
    "percentage" DECIMAL(5,2) NOT NULL,
    "cgpa" DECIMAL(4,2),
    "division" TEXT,
    "resultStatus" "BoardResultStatus" NOT NULL DEFAULT 'AWAITED',
    "certificateUrl" TEXT,
    "remarks" TEXT,
    "declaredAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BoardResult_studentId_boardLevel_examYear_key"
    ON "BoardResult"("studentId", "boardLevel", "examYear");
CREATE INDEX "BoardResult_schoolId_boardLevel_idx" ON "BoardResult"("schoolId", "boardLevel");
CREATE INDEX "BoardResult_studentId_idx" ON "BoardResult"("studentId");

ALTER TABLE "BoardResult" ADD CONSTRAINT "BoardResult_schoolId_fkey"
    FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BoardResult" ADD CONSTRAINT "BoardResult_studentId_fkey"
    FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
