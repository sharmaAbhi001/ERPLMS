# Task: end-to-end QA of the ERPLMS school ERP, portal by portal

You are a QA tester with access to my Chrome browser. ERPLMS is a school ERP plus LMS, and it runs on my machine. Act as each person in one school, one after another: the principal, the coordinator, the accountant, office staff, two teachers, students and parents. Do the real daily work of a school through the UI. Check that each person sees only what they should. Then write a test report (format at the end).

Work through the UI first. Use the API (section 6) only to verify behaviour, to do steps that would open a browser `confirm()` dialog, or to probe access that the UI hides.

---

## 1. Environment

| | |
|---|---|
| Web app | http://localhost:5173 (React SPA) |
| API | http://localhost:3000/api (Express, JSON) |
| Health check | `GET http://localhost:3000/api/health` returns `{"status":"ok","redis":"up"}` |
| School under test | **Prannath** (schoolId **1**) |
| Academic year | id **1** ("20-2027", ACTIVE, current); term id **1** ("term 1") |
| Demo class | **Class 7** (code QA7) with sections **7A** and **7B** |

Every API response has the shape `{ success, message, data }`. Errors use standard HTTP codes: 400 validation, 401 not signed in, 403 no permission or module not in plan, 404, 409 conflict.

**Rules**
- Only create or change data marked as QA demo data: `@test.local` emails, codes starting `QA`. Do not edit or delete existing non-QA records, which are real data.
- Do not click **Delete** buttons, and do not click **Finalise** in Payroll. Both open a native `confirm()` dialog that blocks the browser extension. Do those steps through the API instead (section 6).
- Use a fresh tab for each user. Sign out between users with the avatar menu → Log out.
- If a page shows an error, record it in the report with the URL, the API call that failed (from the Network tab), the status and the message. Then continue.

## 2. Accounts

All QA accounts use the password **`QaDemo@2026`**. Login page: http://localhost:5173/login (email + password).

**Already created:**

| Key | Email | Role | Person | Should land in |
|---|---|---|---|---|
| principal | qa.principal@test.local | SCHOOL_ADMIN | Asha Verma, Principal | Workspace `/s/1/a/1/dashboard` (may first pass through `/org/schools/1` → choose year 20-2027) |
| coordinator | qa.coordinator@test.local | ACADEMIC_COORDINATOR | Rohit Mehra | Workspace |
| accountant | qa.accountant@test.local | ACCOUNTANT | Neha Kapoor | Workspace |
| office | qa.office@test.local | STAFF | Suresh Yadav, Office Assistant | **Staff portal** `/staff/home` |
| teacher1 | qa.teacher.priya@test.local | TEACHER | Priya Sharma, Maths | **Staff portal** `/staff/home` |
| teacher2 | qa.teacher.arjun@test.local | TEACHER | Arjun Singh, English & Science | **Staff portal** `/staff/home` |

**You create these in Phase A** with the principal's **Students → Admit student** form. Students and parents are created together.

| Student | Section / roll | Student login | Parent login (relationship) |
|---|---|---|---|
| Aarav Gupta, M, DOB 14-03-2014 | 7A / 1 | qa.student.aarav@test.local | qa.parent.rakesh@test.local, Rakesh Gupta (FATHER) |
| Diya Patel, F, DOB 02-07-2014 | 7A / 2 | qa.student.diya@test.local | qa.parent.meena@test.local, Meena Patel (MOTHER) |
| Kabir Khan, M, DOB 21-11-2013 | 7A / 3 | qa.student.kabir@test.local | qa.parent.imran@test.local, Imran Khan (FATHER) |
| Ananya Gupta, F, DOB 09-01-2014 | 7B / 1 | qa.student.ananya@test.local | **same parent** qa.parent.rakesh@test.local. Admission should *link* the existing parent (sibling) rather than fail. |

All these logins use the password `QaDemo@2026`. Rakesh Gupta then has two children, which tests the parent portal's child switcher.

## 3. How access works (what you are testing)

Every page and API call passes three gates:
1. **Plan:** the school's subscription includes the module (`GET /entitlements/me?schoolId=1`). Prannath is on a plan with every module.
2. **Audience:** staff pages are for staff. Students and parents only ever see their own portal.
3. **Permission:** the user's role in this school holds the page's permission code.

**Permission tiers:**
- `school.X.read` covers the whole school.
- `school.X.read.assigned` covers only the sections a **teacher** teaches or is class teacher of. For fees, only the sections they are *class teacher* of.
- `school.X.read.own` covers a student's or parent's own records.

**Where people land after login:**
- **Students** → `/student/home`; **parents** → `/parent/home`.
- **Teachers and non-teaching STAFF** → `/staff/home`.
- **Admins** (SCHOOL_ADMIN, ACADEMIC_COORDINATOR, ACCOUNTANT, ORG_*) → the workspace `/s/1/a/1/...`.
- If a portal user opens a workspace URL, the app must redirect them to their own portal.

**Role permissions in school 1:**
- **SCHOOL_ADMIN:** all `school.*` codes.
- **ACADEMIC_COORDINATOR:**
  - Academics, classes, students and subjects: read and manage.
  - Teachers: read.
  - Timetable and exams: read and manage.
  - Attendance: read.
  - LMS: read and manage.
  - Import: manage.
  - Communication: read and manage.
- **ACCOUNTANT:** students read, fees read and manage, parents read.
- **STAFF:** academics read, students read, fees read, attendance read.
- **TEACHER:**
  - academics, classes, subjects, timetable: read (school-wide);
  - students: read.assigned;
  - attendance: read.assigned and manage.assigned;
  - exams: read.assigned and manage.assigned;
  - fees: read.assigned;
  - LMS: read and manage;
  - communication: read;
  - AI: use.
- **STUDENT / PARENT:** `.own` codes for timetable, exams, fees and attendance (parents also `students.read.own`), plus LMS read and communication read.

Note: STAFF has no library, HR or payroll permissions. Expect the office user to see no Library desk, and record that as a finding.

**Teacher assignments to set up** (Phase A, principal → Teachers → assign):
- **Priya:** class teacher of **7A**. Teaches Maths in 7A and 7B, Hindi in 7A, Social Studies in 7A.
- **Arjun:** class teacher of **7B**. Teaches English and Science in 7A and 7B, Social Studies in 7B, Hindi in 7B.

What this means for the teachers:
- Priya can take attendance and enter marks for 7A and 7B.
- Priya sees **fees only for 7A**, Arjun **only for 7B**.
- Neither teacher can see the other classes (5, 6th, 8th, LKG).

## 4. Page map

### Workspace `/s/1/a/1/<path>` (admins)

| Path | Page | Needs |
|---|---|---|
| dashboard | Dashboard | (all) |
| academics, academics/terms | Academic years & terms | school.academics.read |
| classes | Classes & sections | school.classes.read |
| students, students/new, students/:id | Directory, Admit, Student 360 | school.students.read |
| teachers | Teachers + assignments | school.teachers.read |
| staff | Staff accounts | school.staff.read |
| parents | Parents | school.parents.read |
| subjects | Subjects | school.subjects.read |
| fees, fees/payments, fees/reports, fees/categories, fees/invoices | Fee setup, Collect payment, Reports | school.fees.read |
| timetable, timetable/periods | Timetable builder, Bell periods | school.timetable.read |
| attendance | Take attendance | school.attendance.read |
| exams, results | Exams & marks, Results | school.exams.read |
| import | CSV/Excel import | school.import.manage |
| notices, lms | Notices, LMS | communication.read / lms.read |
| analytics, ai | Analytics, AI assistant | analytics.read / ai.use |
| ops/library | Library: issue & return, catalogue, loans, rules | school.library.read |
| ops/hr | HR: employees, salary, leave | school.hr.read |
| ops/payroll | Payroll runs, payslips, PF settings | school.payroll.read |
| ops/transport, ops/hostel | Transport, Hostel (out of scope: only check that they load) | |

The header has an **Organisation** button (org-level users only) and a year switcher.

### Staff portal `/staff/<path>` (teachers and STAFF)
- home: scoped dashboard ("My classes" for teachers)
- timetable: My timetable (teachers only)
- students, students/:id: My students
- attendance; exams (marks entry); results
- fees/payments: Class fees (read-only)
- lms; library-desk (needs library.read)
- payslips: My payslips; leave: My leave; library: My books; notices

Each item is shown only if the user has the matching permission.

### Student portal `/student/<path>`
home, timetable, my-results, lms, library (My books), my-fees, notices.

### Parent portal `/parent/<path>`
home, timetable (with a child switcher), my-results, my-fees, library, lms, notices.

## 5. Test plan

Record each step for the report: **pass/fail, URL, what you saw, and API errors**.

### Phase A: Principal sets up the school (qa.principal)
1. Log in. Note the landing URL and every sidebar item.
2. **Teachers:** add the assignments in section 3. Check the list shows them.
3. **Timetable:** open 7A and 7B. Fill any empty slot so each has 6 periods × Mon–Sat. A teacher must not be double-booked in the same slot; note whether the app prevents it.
4. **Students → Admit:** admit the 4 students in section 2. For Ananya, enter Rakesh's existing email and confirm it links as a sibling. Open **Student 360** for Aarav: profile, parents, fees tab, attendance, results.
5. **Notices:**
   - Publish "Winter break: 28 Dec – 3 Jan" for the whole school.
   - Publish "Class 7 Half-Yearly results published", targeted to Class 7.
6. **Library:**
   - Add 5 books with copies: Wings of Fire (3), NCERT Mathematics Class 7 (5), The Story of My Experiments with Truth (2), Malgudi Days (2), Oxford Student Atlas (1). Note the auto accession numbers (ACC-000001…).
   - Issue: Wings of Fire → Aarav; Malgudi Days → Diya and → Ananya; The Story of My Experiments with Truth → **staff** borrower Arjun Singh.
   - Issue a 2nd book to Aarav (allowed). Then try a 3rd: it must be refused, because the student limit is 2.
   - Return one copy with condition FAIR. Renew one loan.
   - Check the Loans tab filters and the Rules tab (14 / 30 days, 2 / 5 books, "no late fines").
7. **HR:**
   - Click **Sync teachers & staff**. All 6 QA staff and teachers should appear, linked to their logins.
   - Edit salaries (₹/month):

     | Person | Basic | DA | HRA | Conveyance | Special |
     |---|---|---|---|---|---|
     | Principal | 45000 | 9000 | 18000 | 3200 | 6800 |
     | Priya | 32000 | 6400 | 12800 | 1600 | 2200 |
     | Arjun | 28000 | 5600 | 11200 | 1600 | 1600 |
     | Coordinator | 36000 | 7200 | 14400 | 1600 | 2800 |
     | Accountant | 24000 | 4800 | 9600 | 1600 | – |
     | Office | 12000 | 2400 | 4800 | 800 | – |

     Add bank, IFSC, PAN and UAN for at least the teachers.
   - The dialog's live preview must show PF = 12% of (basic + DA), capped at ₹15,000. That gives ₹1,800 for anyone with basic + DA ≥ 15,000.
8. **Payroll:**
   - Open PF settings: 12% / 12%, ceiling 15000, cap on.
   - Generate **2026-11**. Check each net = gross − PF. For example, Priya: gross ₹55,000, PF ₹1,800, net ₹53,200.
   - Click **Adjust** on one payslip: bonus 1000 increases gross but not PF.
   - Open a payslip and check **Print / PDF** opens a print preview.
   - Download the **Bank sheet** CSV.
   - Finalise and mark paid **through the API** (section 6), not the buttons.
   - Generate **2026-12** and leave it as a draft until Phase E.

### Phase B: Coordinator runs academics (qa.coordinator)
1. Landing URL and sidebar. Expect **no** Fees, HR, Payroll or Library.
2. **Exams:**
   - Create "Half-Yearly Exam", code QA-HY-7, Class 7, term 1, date 01-12-2026.
   - Add papers: Mathematics, Science and English, each out of 100, pass mark 33.
3. **Bell periods:** periods 1–6 should exist. Note the times.
4. Try opening `/s/1/a/1/fees/reports` and `/s/1/a/1/ops/payroll` directly. They should be denied and redirect to the dashboard.

### Phase C: Accountant runs fees (qa.accountant)
1. Landing URL and sidebar (fees, students and parents only).
2. **Fees:** set the Class 7 structure: Tuition ₹2,500 monthly, Annual charges ₹6,000 annual, Exam fee ₹800 quarterly. Generate dues for existing students (backfill).
3. **Collect payment:**
   - Aarav ₹18,500 ONLINE, ref UPI-QA-0001.
   - Diya ₹7,500 CASH.
   - Ananya ₹12,500 CHEQUE, ref CHQ-445566.
   - Open and print one receipt.
4. **Fee reports:** check the summary, aging and payments tabs, and that the numbers add up.
5. Try `/s/1/a/1/ops/hr` and `/s/1/a/1/exams`: they should be denied.

### Phase D: Teachers (qa.teacher.priya, then qa.teacher.arjun)
1. Must land on `/staff/home`, **not** the workspace. Then try `/s/1/a/1/dashboard`: it should redirect back to `/staff/home`.
2. **My timetable:** periods should show Priya's classes across 7A and 7B. On a phone-width window (≤ 768px), check the day-by-day view.
3. **My students:** only Class 7 students should be visible. No students from classes 5, 6th, 8th or LKG.
4. **Attendance:** Priya takes 7A for 21, 22, 23 and 24 Dec 2026.
   - Diya is absent on 22 Dec, Kabir is on leave on 24 Dec.
   - Arjun takes 7B for the same days.
   - Neither teacher should be offered any section they don't teach.
5. **Marks entry:**
   - Priya enters Maths: Aarav 88, Diya 92, Kabir 61, Ananya 79.
   - Arjun enters Science (81, 85, 54, 90) and English (74, 95, 68, 83), in the same order.
   - A teacher must **not** see a **Publish** button.
6. **Class fees:** Priya sees 7A only, Arjun sees 7B only. Read-only: no Collect, Concession or Refund buttons.
7. **LMS:** Priya creates the course "Mathematics – Class 7" (code QA-LMS-M7), a module "Unit 1: Integers", a lesson, and enrolls Class 7.
8. **My leave:**
   - Arjun applies for 1 day of **unpaid** leave on 15-12-2026 ("Family function").
   - Arjun applies for 2 days of casual leave on 08–09 Jan 2027.
   - Arjun withdraws the casual request, then applies for it again.
9. **My payslips:** after Phase A step 8, Priya should see **November 2026** (paid), and the payslip should open and print. She must not see the December draft.
10. **My books:** Arjun should see The Story of My Experiments with Truth on loan.

### Phase E: Back as principal
1. **HR → Leave:** approve Arjun's unpaid day.
2. **Payroll 2026-12:** click **Recalculate**. Arjun now has 1 LOP day (30/31 paid days), so his pay is pro-rated.
3. **Exams → Publish** the Half-Yearly exam (coordinator or principal; the coordinator should be allowed).
4. **Results:** the class result sheet and ranks show for Class 7.

### Phase F: Students (each of the 4)
1. Must land on `/student/home`.
2. **Home:** name, class and roll; latest term %; outstanding fees; "Periods today"; Today card.
3. **Timetable:** the full week for their own section only. Kabir and Diya see 7A, Ananya sees 7B. Today is highlighted.
4. **Results:** their own Half-Yearly marks and grade, with a printable report card.
5. **Fees:** their dues and the payments received.
6. **My books:** Aarav sees 2 books, Diya 1. **Notices:** both notices. **Learning:** the Maths course.
7. **Negative tests:** open these URLs; all must redirect to `/student/home`:
   - `/s/1/a/1/students`
   - `/s/1/a/1/fees/payments`
   - `/staff/home`
   - `/parent/home`

   Then run, in the console, the `api('GET','/students?schoolId=1&academicYearId=1')` call from section 6. It must return **403**.

### Phase G: Parents
1. **Rakesh** (qa.parent.rakesh): lands on `/parent/home` and sees **two children** (Aarav 7A, Ananya 7B).
   - Timetable: the child switcher changes between the 7A and 7B timetables.
   - Results and fees are shown for both children.
   - Library shows both children's books.
2. **Meena and Imran:** each sees only their own child.
3. **Negative tests:**
   - Opening a workspace URL redirects to `/parent/home`.
   - In the console, run `api('GET','/me/timetable?academicYearId=1&studentId=<another family's studentId>')`. It must return **403**.

### Phase H: Office staff (qa.office)
1. Must land on `/staff/home`.
2. Sidebar: My students, Class fees, My payslips (November visible after HR has salary for them), My leave, My books, Notices. **No** My timetable, Attendance, Marks or Library desk.
3. Record exactly what is visible and whether it makes sense for an office assistant.

### Phase I: Cross-checks
- **Dashboard numbers:** students, fee collected and attendance %. Do they match what you entered?
- **Responsive:** repeat one page per portal at 390 px width. The bottom tab bar appears and content does not overflow.
- **Dark mode:** use the theme toggle on one page per portal.
- **Performance:** note any page that takes more than 2 s or shows a spinner forever.
- **Console errors:** in DevTools → Console, list any red errors per page.

## 6. API reference (for verification and dialog-free actions)

The access token is kept in memory and the refresh token in an httpOnly cookie. To call the API from the DevTools console while signed in on localhost:5173, paste this helper once per tab:

```js
const API = "http://localhost:3000/api";
let TOKEN = (await (await fetch(API + "/auth/refresh", { method: "POST", credentials: "include" })).json()).data.accessToken;
const api = async (method, path, body) => {
  const r = await fetch(API + path, { method, credentials: "include",
    headers: { Authorization: "Bearer " + TOKEN, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  console.log(method, path, r.status, j.message ?? "", j.data);
  return { status: r.status, data: j.data };
};
```

This rotates the refresh cookie, so reload the page after using the console.

**Doing the Payroll Finalise step without the dialog:**
```js
const runs = await api('GET','/ops/payroll?schoolId=1');                 // find the run id for 2026-11
await api('POST', '/ops/payroll/<runId>/finalize');
await api('POST', '/ops/payroll/<runId>/pay');
```

### Endpoints
Most endpoints take `schoolId` (query for GET, body for writes), and many also take `academicYearId`. "→" is followed by the permission the endpoint requires.

**Auth `/auth`**
- `POST /login {email,password}` → returns `{accessToken,user}` and sets the refresh cookie.
- `POST /refresh`, `POST /logout`, `GET /me`.
- `POST /context {academicYearId,schoolId}` → sets the session year.

**Me (self-service, any signed-in user) `/me`**
- `GET /context?schoolId`: kind, school, year, children.
- `GET /timetable?academicYearId[&studentId]`: student: own section; parent: a child (403 for someone else's child); teacher: own periods.
- `GET /payslips`, `GET /payslips/:id`: finalised or paid only, own only.
- `GET /leave`, `POST /leave {startDate,endDate,leaveType: CASUAL|SICK|EARNED|UNPAID|MATERNITY|OTHER, reason}`, `DELETE /leave/:id` (pending only).
- `GET /employee`; `GET /library` (own loans, or the children's).

**Portal `/portal`**: `GET /home` (student or parent home data), `GET /session?academicYearId`.

**Academics `/academics`**
- `GET|POST /sessions`, `PATCH /sessions/:id/status`, `GET|POST /terms` → academics.read / manage.
- `GET|POST /classes`, `POST /sections {classId,sectionName,sectionCode}` → classes.read / manage.

**Subjects:** `GET|POST /subjects` → subjects.read / manage.

**Teachers `/teachers`**
- `GET`, `POST {email,password,firstName,lastName,phoneNumber,designation}` → teachers.read / manage.
- `POST /assignments {schoolId,teacherId,classId,sectionId,academicYearId,subjectId?,asClassTeacher?}`.

**Staff `/staff`:** `GET`, `POST {…, roleCode: STAFF|ACCOUNTANT|ACADEMIC_COORDINATOR|SCHOOL_ADMIN}` → staff.read / manage.

**Parents:** `GET|POST /parents` → parents.read / manage.

**Students `/students`**
- `GET ?schoolId&academicYearId`, `GET /:id`, `GET /:id/360` → students.read or students.read.assigned (teachers are scoped to their sections).
- `POST /admit {schoolId,academicYearId,classId,sectionId,rollNumber,student{…,email,password},parents[{…,email,password?,relationship,isPrimary}]}` → students.manage.
- `POST /enrollments`, `PATCH /enrollments/:id`, `POST /enrollments/promote|bulk-promote`.

**Timetable `/timetable`**
- `GET|POST /periods` → timetable.read / manage.
- `GET|POST /` (one timetable per section).
- `PUT /entries {timetableId,dayOfWeek,periodId,subjectId,teacherId,roomNumber}`, `DELETE /entries/:entryId`.

**Attendance `/attendance`**
- `GET`, `GET /:id`, `POST {schoolId,academicYearId,classId,sectionId,attendanceDate,rows[{studentEnrollmentId,status: PRESENT|ABSENT|LEAVE|TARDY|EARLY_OUT|EXCUSED}]}`.
- → attendance.read/manage or the `.assigned` variant (own sections only).

**Exams `/exams`**
- `GET`, `POST` (exam), `POST /papers`, `GET /papers/:paperId` → exams.read/manage or `.assigned`.
- `POST /marks {examPaperId,marks[{studentEnrollmentId,obtainedMarks}]}` → exams.manage or `.assigned`.
- `POST /publish {examId}` → **exams.manage only** (a teacher gets 403).
- `GET /report-card` (also `.own`); `GET|POST /board-results`.

**Fees `/fees`**
- Reads → fees.read, or `.assigned` for a class teacher's own section:
  - `GET /settings`, `GET /class-structures`
  - `GET /payments/board`, `GET /payments/history`, `GET /payments/:id/receipt`
  - `GET /reports/summary|payments|aging`
- `PUT /class-structures {schoolId,academicYearId,classId,lines[{feeLineType: TUITION|ANNUAL|EXAM|OTHER,amount,frequency: MONTHLY|QUARTERLY|ANNUAL,label?}]}` → fees.manage.
- `POST /assignments/backfill {schoolId,academicYearId,classId}` → fees.manage.
- `POST /payments {schoolId,studentEnrollmentId,amount,modeOfPayment: CASH|CHEQUE|ONLINE|CREDIT_CARD|DEBIT_CARD,paidByName?,referenceNo?}` → fees.manage.
- `POST /concessions`, `POST /refunds`, `GET|POST /categories`, `GET|POST /invoices` → fees.manage.
- `GET /me` → fees.read.own (student or parent).

**Notices `/notices`**
- `GET` → communication.read.
- `POST {schoolId,academicYearId?,classId?,sectionId?,title,body,publish}` → communication.manage.
- `GET /inbox`, `PATCH /inbox/:id/read`.

**LMS `/lms`**
- `GET /courses`, `GET /me` → lms.read.
- `POST /courses|modules|lessons|enroll-class|assignments|quizzes`, `POST /assignments/grade` → lms.manage.
- `POST /progress`, `POST /assignments/submit`, `POST /quizzes/attempt` → lms.read.

**Library `/ops/library`** (module LIBRARY; read → library.read, writes → library.manage)
- `GET /summary`, `GET /items?q&category`, `GET /items/:id` (copies plus loan history).
- `POST /items {title,author,isbn,category,shelfLocation,copies,accessionNumbers?}`, `PATCH /items/:id`, `DELETE /items/:id`.
- `POST /items/:id/copies {count}`, `PATCH /copies/:id {status: AVAILABLE|LOST|DAMAGED|WITHDRAWN, condition}`, `GET /copies/lookup?accession`.
- `GET /borrowers?q` (students and staff).
- `POST /issue {schoolId, accessionNumber|copyId|itemId, borrowerType: STUDENT|STAFF, studentEnrollmentId|borrowerUserId, days?}`:
  - 409 when the borrower is at their limit or the copy is not available.
- `GET /issues?status=active|overdue|returned|all&borrowerType&q`.
- `POST /issues/:id/return {condition: NEW|GOOD|FAIR|POOR|DAMAGED|LOST}`, `POST /issues/:id/renew {days?}`.
- `GET|PUT /settings {studentLoanDays,staffLoanDays,studentMaxBooks,staffMaxBooks}`.
- No fines exist by design.

**HR `/ops/hr`** (module HR; hr.read / hr.manage)
- `GET /employees` (plus a directory with a not-synced count), `GET /employees/:id`.
- `POST /employees`, `PATCH /employees/:id {basicPay,da,hra,conveyance,specialAllowance,otherAllowance,pfApplicable,uan,pan,bankName,bankAccountNo,ifsc,status,employeeType}`.
- `POST /employees/sync {schoolId}`: creates or links HR records for every teacher and staff login.
- `GET /leave?status`, `POST /leave` (record on someone's behalf), `PATCH /leave/:id {status: APPROVED|REJECTED}`:
  - a person cannot decide their own leave.

**Payroll `/ops/payroll`** (module PAYROLL; payroll.read / payroll.manage)
- `GET|PUT /settings {pfEnabled,pfEmployeeRate,pfEmployerRate,pfWageCeiling,pfCapAtCeiling}`.
- `GET /` (runs with totals), `GET /:id` (run with payslips).
- `POST /generate {schoolId,periodKey:"YYYY-MM"}`:
  - 409 if the month already exists;
  - 400 if no salary is set.
- `PATCH /items/:id {lopDays,bonus,otherDeductions,remarks}` (draft only, otherwise 409). `DELETE /items/:id`.
- `POST /:id/recalculate` (draft; keeps manual bonus and deductions). `POST /:id/finalize`. `POST /:id/pay` (only after finalise). `DELETE /:id` (draft only).
- `GET /items/:id/payslip`.

**Payroll maths** (the expected values):
- `paid days = days in month − approved UNPAID leave days in that month`.
- Each earning is `monthly × paid/days`, rounded to paise. Bonus is added on top.
- PF uses `PF wage = basic + DA` (pro-rated), capped at ₹15,000. Employee PF is `round(12% of PF wage)`; the school's PF is the same and is **not** deducted.
- `net = gross − (employee PF + other deductions)`.

**Other**
- `GET /dashboard/school?schoolId&academicYearId` (teachers get `scope:"assigned"` and `myClasses`).
- `GET /entitlements/me?schoolId`, `GET /schools/:id`.
- `/imports/*` (CSV import wizard), `/ai/ask`, `/rbac/*` (roles matrix, org level).
- Transport and hostel are under `/ops/transport/*` and `/ops/hostel/*` (low priority).

## 7. Report format

Write the report as a document with these sections:

1. **Summary:** what you tested, the overall pass rate, and the top 5 issues by severity.
2. **Users & roles:** one row per account: email, role, portal, landing URL (expected vs actual), and whether login worked.
3. **Page access matrix:** rows are pages (every workspace and portal path in section 4); columns are principal, coordinator, accountant, office, teacher1, teacher2, student, parent. Each cell is ✅ visible and working / 🔒 locked by plan / ⛔ hidden or redirected (correctly) / ❌ wrong (visible when it should not be, or broken).
4. **Page notes:** for each page you opened: purpose, main actions available to that user, data shown (counts, key numbers), load time, console errors, and screenshots of problems.
5. **Functional results by phase (A–I):** each step marked pass or fail, with evidence (values seen, API status codes).
6. **API checks:** a table of method, path, user, expected status, actual status and note. Cover at least every negative test in Phases B–H.
7. **Data verification:**
   - Fees: expected vs shown totals.
   - Payroll: per-person gross, PF and net for 2026-11 and 2026-12, compared with the formula.
   - Attendance %.
   - Exam totals and ranks.
8. **Bugs & UX issues:** ID, severity (blocker, major, minor, cosmetic), steps to reproduce, expected, actual, URL and API call.
9. **Suggestions:** missing features or confusing flows you ran into while operating the school.
