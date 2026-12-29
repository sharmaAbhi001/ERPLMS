-- Deduplicate attendance sessions (keep latest id) then enforce uniqueness.
DELETE FROM "AttendanceSession" a
USING "AttendanceSession" b
WHERE a."schoolId" = b."schoolId"
  AND a."academicYearId" = b."academicYearId"
  AND a."classId" = b."classId"
  AND a."sectionId" = b."sectionId"
  AND a."attendanceDate" = b."attendanceDate"
  AND a.id < b.id;

CREATE UNIQUE INDEX "AttendanceSession_schoolId_academicYearId_classId_sectionId_attendanceDate_key"
  ON "AttendanceSession" ("schoolId", "academicYearId", "classId", "sectionId", "attendanceDate");

-- Postgres UNIQUE allows multiple NULLs; prevent duplicate class timetables without a term.
DELETE FROM "Timetable" a
USING "Timetable" b
WHERE a."schoolId" = b."schoolId"
  AND a."academicYearId" = b."academicYearId"
  AND a."classId" = b."classId"
  AND a."sectionId" = b."sectionId"
  AND a."termId" IS NULL
  AND b."termId" IS NULL
  AND a.id < b.id;

CREATE UNIQUE INDEX "Timetable_school_year_class_section_null_term_key"
  ON "Timetable" ("schoolId", "academicYearId", "classId", "sectionId")
  WHERE "termId" IS NULL;
