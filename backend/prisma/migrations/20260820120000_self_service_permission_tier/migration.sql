-- Self-service ("own") permission tier for STUDENT / PARENT roles.
--
-- Before this migration the seeded STUDENT and PARENT roles held the same broad
-- school.*.read codes used by staff. Because the read endpoints authorize on school
-- membership alone, any student or parent could read the whole school's fee register,
-- reports, student directory and other families' report cards.
--
-- This migration is idempotent and safe to re-run.

-- 1. Ensure the new permission codes exist (the seed also upserts them; whichever
--    runs first wins and the other no-ops).
INSERT INTO "Permission" ("permissionName", "permissionCode", "module", "action", "scopeLevel", "description", "isActive", "isDeleted", "createdAt", "updatedAt")
VALUES
  ('Read own children',   'school.students.read.own',   'students',   'read', 'SCHOOL', 'Self-service: only students linked to the caller',                    true, false, NOW(), NOW()),
  ('Read own fees',       'school.fees.read.own',       'fees',       'read', 'SCHOOL', 'Self-service: only the caller''s own or their children''s fees',       true, false, NOW(), NOW()),
  ('Read own timetable',  'school.timetable.read.own',  'timetable',  'read', 'SCHOOL', 'Self-service: only the caller''s own class timetable',                true, false, NOW(), NOW()),
  ('Read own attendance', 'school.attendance.read.own', 'attendance', 'read', 'SCHOOL', 'Self-service: only the caller''s own or their children''s attendance', true, false, NOW(), NOW()),
  ('Read own results',    'school.exams.read.own',      'exams',      'read', 'SCHOOL', 'Self-service: only the caller''s own or their children''s results',    true, false, NOW(), NOW())
ON CONFLICT ("permissionCode") DO NOTHING;

-- 2. Revoke the broad staff read codes from every STUDENT / PARENT role, at every
--    scope: the system template plus all org and school clones already provisioned.
DELETE FROM "RolePermission" rp
USING "Role" r, "Permission" p
WHERE rp."roleId" = r.id
  AND rp."permissionId" = p.id
  AND r."roleCode" IN ('STUDENT', 'PARENT')
  AND p."permissionCode" IN (
    'school.students.read',
    'school.fees.read',
    'school.timetable.read',
    'school.attendance.read',
    'school.exams.read'
  );

-- 3. Grant the matching self-service codes in their place.
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r.id, p.id
FROM "Role" r
JOIN "Permission" p
  ON p."permissionCode" = ANY (
       CASE r."roleCode"
         WHEN 'STUDENT' THEN ARRAY[
           'school.fees.read.own',
           'school.timetable.read.own',
           'school.attendance.read.own',
           'school.exams.read.own'
         ]
         WHEN 'PARENT' THEN ARRAY[
           'school.students.read.own',
           'school.fees.read.own',
           'school.timetable.read.own',
           'school.attendance.read.own',
           'school.exams.read.own'
         ]
       END
     )
WHERE r."roleCode" IN ('STUDENT', 'PARENT')
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
