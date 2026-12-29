# ERPLMS — Browser QA report (round 1)

- **Date:** 27 Dec 2026
- **Tested in:** the user's Chrome, via the Claude in Chrome extension
- **App:** frontend `localhost:5173`, backend `localhost:3000/api`, hosted Neon DB, school 1 "Prannath", year 1 "20-2027"
- **Method:** each account signed in through the real login form. I opened every route in its sidebar, plus the routes it should not reach. For each page I recorded where it landed, its heading, load time, failed API calls (4xx/5xx) and any error text on screen. Read-only: no records were created, changed or deleted.

## 1. Accounts tested

| Account | Role | Lands on after login | Area |
|---|---|---|---|
| qa.principal@test.local | SCHOOL_ADMIN | `/org/schools/1` → Open workspace | Admin workspace `/s/1/a/1/*` |
| qa.coordinator@test.local | ACADEMIC_COORDINATOR | `/org/schools/1` → Open workspace | Admin workspace |
| qa.accountant@test.local | ACCOUNTANT | `/org/schools/1` → **blank page** (BUG-1) | Admin workspace (reachable only by typing the URL) |
| qa.teacher.priya@test.local | TEACHER | `/staff/home` | Staff portal |
| qa.office@test.local | STAFF | `/staff/home` | Staff portal |
| Student / Parent | — | **not tested**: no student or parent login exists yet | `/student`, `/parent` |

## 2. Page access matrix — admin workspace (`/s/1/a/1/…`)

✅ = page loads with no failed API calls · ↩ = guard sends the user back to Today (correct) · ⚠ = loads but has a problem

| Page | Route | Principal | Coordinator | Accountant |
|---|---|---|---|---|
| Today (dashboard) | dashboard | ✅ | ✅ | ✅ |
| Students | students | ✅ | ✅ | ⚠ "Insufficient permissions" (BUG-3) |
| Teachers | teachers | ✅ | ✅ | ↩ |
| Staff | staff | ✅ | ↩ | ↩ |
| Parents | parents | ✅ | ↩ | ✅ |
| Academics | academics | ✅ | ✅ | ↩ |
| Classes & sections | classes | ✅ | ✅ | — |
| Subjects | subjects | ✅ | ✅ | — |
| Timetable | timetable | ✅ | ✅ | — |
| Attendance | attendance | ✅ | ✅ | — |
| Exams & marks | exams | ✅ | ✅ | — |
| Results | results | ✅ | ✅ | — |
| Fee plans | fees | ✅ | ↩ | ✅ |
| Fee collection | fees/payments | ✅ | — | ✅ |
| Fee reports | fees/reports | ✅ | — | ✅ |
| Notices | notices | ✅ | ↩ (FIND-2) | — |
| Learning (LMS) | lms | ✅ | ↩ | — |
| Analytics | analytics | ✅ | ↩ | — |
| Import | import | ✅ (AI-scan notice shown; no AI key, as expected) | ↩ | — |
| Library | ops/library | ✅ | ↩ | — |
| HR | ops/hr | ✅ | ↩ | — |
| Payroll | ops/payroll | ✅ | ↩ | — |

"—" means the page is not in that role's sidebar and was not opened directly.

**Sidebar per role**
- **Principal:** Today, Students, Teachers, Staff, Parents, Academics, Classes, Subjects, Timetable, Attendance, Exams, Results, Fees (Structure / Payments / Reports), Notices, LMS, Analytics, AI, Import, Transport, Library, Hostel, HR, Payroll.
- **Coordinator:** Today, Students, Teachers, Academics, Classes, Subjects, Timetable, Attendance, Exams, Results.
- **Accountant:** Today, Students, Parents, Fees (Structure / Payments / Reports).

## 3. Page access matrix — staff portal (`/staff/…`)

| Page | Route | Teacher (Priya) | Office staff |
|---|---|---|---|
| Home | home | ✅ | ✅ |
| My timetable | timetable | ✅ | ↩ (not a teacher, correct) |
| Notices | notices | ✅ | ⚠ GET /notices → 403, shows "No notices yet" (BUG-4) |
| My students | students | ✅ | ⚠ "Insufficient permissions" (BUG-3) |
| Attendance | attendance | ✅ | ↩ |
| Marks entry | exams | ✅ | — |
| Results | results | ✅ | — |
| Class fees | fees/payments | ✅ (read-only) | ✅ (read-only) |
| My payslips | payslips | ✅ | ✅ |
| Learning | lms | ✅ | — |
| My books | library | ✅ | ✅ |
| My leave | leave | ✅ | ✅ |
| Library desk | library-desk | ↩ (no library.manage) | — |
| Admin workspace | /s/1/a/1/fees | ↩ to /staff/home ✅ | — |
| Org dashboard | /org | ⚠ **opens** (BUG-2) | — |

## 4. Bugs and findings

| ID | Severity | Where | What happens | Cause / fix |
|---|---|---|---|---|
| BUG-1 | **High** | Login as Accountant | After sign-in the screen goes blank; reload shows "Loading session…" then blank again. The Accountant cannot reach the app without typing `/s/1/a/1/fees`. | `/org/*` requires `org.schools.read` or `school.academics.read`, and the Accountant has neither. `RequireAuth` redirects to `redirectPathForUser` = `/org/schools/1`, which has the same guard, so it loops. Fix: send SCHOOL-level users without `academics.read` straight into the current year's workspace, or let `/org/schools/:id` accept any `school.*` permission. ([RequireAuth.tsx](frontend/src/components/RequireAuth.tsx), [auth.tsx:163](frontend/src/lib/auth.tsx#L163)) |
| BUG-2 | Medium | Teacher opens `/org` | A portal user (Teacher) can open the organisation dashboard by URL. | `OrgLayout` has no `portalOf` redirect, unlike `SessionLayout`. Add the same `if (portalOf(user)) return <Navigate to={portalHome(...)} />`. |
| BUG-3 | Medium | Students page as Accountant and Office staff | The page shows "Insufficient permissions" because it also loads `/academics/classes` and `/academics/sessions` (403). | Make those lookups optional (`.catch(() => [])`) so the list still renders, or grant `school.academics.read`. |
| BUG-4 | Medium | Staff portal → Notices (Office staff) | `GET /notices` → 403; the page says "No notices yet" instead of showing the inbox. | [NoticesPage.tsx:33](frontend/src/pages/session/NoticesPage.tsx#L33) always calls the manage list. In portals it should use `/notices/inbox`. |
| FIND-1 | Low | Students page (every role) | "Promote" and "Admit student" buttons show even for Teacher, Office staff and Accountant, who can't use them (the API rejects the action). | Hide them unless the user has `school.students.manage`. ([StudentsDirectoryPage.tsx:210](frontend/src/pages/session/StudentsDirectoryPage.tsx#L210)) |
| FIND-2 | Low | Coordinator | No Notices or LMS access. Probably intended, but a coordinator usually posts circulars. | Role-template decision. |
| FIND-3 | Low | Accountant header | Workspace header shows "School / Session" with no school or year name (no `academics.read` to load them). | Use names from `/auth/context` instead. |
| FIND-4 | Perf | All | Login 4–9 s, token refresh about 6 s, `/exams` 3–5 s, `/students` 1.5–2.5 s. Each GET fires twice in dev (React StrictMode). | Neon round-trip latency. Check query counts and indexes on exams/students. The double calls only happen in dev. |
| FIND-5 | Info | Payroll / delete buttons | These use `window.confirm`, so they were deliberately not clicked (it blocks browser automation). | Consider the in-app `AlertDialog` for consistency. |

## 5. Fix status (27 Dec 2026, re-tested in Chrome)

| ID | Status | Change | Re-test |
|---|---|---|---|
| BUG-1 | ✅ Fixed | New `/s/:schoolId` entry route ([SchoolEntry.tsx](frontend/src/components/SchoolEntry.tsx)) resolves the current year via `/me/context`. `redirectPathForUser` sends SCHOOL users who can't list years there. `RequireAuth` now shows "No access to this area" instead of redirecting to itself. | Accountant: login → `/s/1` → `/s/1/a/1/dashboard` |
| BUG-2 | ✅ Fixed | `OrgLayout` redirects portal users to their portal home. | Teacher: `/org` and `/org/schools/1` → `/staff/home` |
| BUG-3 | ✅ Fixed | Students page: the class list is optional (built from the students' enrollments when academics can't be read); the years list is fetched only for managers. | Accountant and Office staff: list and class filters load |
| BUG-4 | ✅ Fixed | New `GET /me/notices` (published circulars, any school member). The Notices page uses it when the user lacks `communication.read`. | Office staff: `/me/notices` 200 |
| FIND-1 | ✅ Fixed | Promote, Admit, Import and the selection checkboxes show only with `school.students.manage`. | Accountant/Teacher: hidden; Principal: shown |
| FIND-3 | ✅ Fixed | Header falls back to `/me/context` for school and year names; the "change year" button is hidden for roles that can't pick a year. | Accountant header: "Prannath · 20-2027 · ACTIVE" |
| FIND-5 | ✅ Fixed (payroll) | Payroll Delete/Finalise use an in-app `AlertDialog` instead of `window.confirm`. | Type-checked; not clicked (no draft run exists) |
| BUG-5 | ✅ Fixed | Teacher assignment: a second class teacher for a section crashed with 500 (unhandled unique constraint). Ticking "class teacher" together with a subject also silently dropped the subject. The handler now does both and returns 409 with the current class teacher's name. The error handler maps any Prisma P2002 to 409 and P2003 to 400. | 7A (class teacher Priya): assigning another teacher → 409 "already has a class teacher: Priya Sharma"; repeating Priya → 409 |
| FIND-2 | Open | Coordinator Notices/LMS access is a role-template decision. | — |
| FIND-4 | Open | Neon latency / query tuning. | — |

`window.confirm` is still used in OrgUsersPage, ResultsPage and SuperBillingPage (outside this round's scope).

## 6. Not covered yet

- **Student portal** and **Parent portal**: there is no student or parent login with data in school 1. Testing them needs QA students, parents and enrollments created in the DB.
- **Write flows** (admit, collect fee, mark attendance, enter marks, issue book, run payroll): this round was read-only.
- Teacher row-scoping by data (Priya has no class assignment yet, so her Home shows 0 students).
