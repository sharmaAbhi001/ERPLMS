# ERPLMS - Product & Technical Overview

A multi-tenant school management platform for organizations that run one or many campuses. Super Admins provision organization owners; owners run schools; school staff work inside an academic year (session) for students, fees, attendance, timetable, and exams.

There is **no public signup**. Every account is created inside the product.

This document is written for both audiences:

- **Non-technical**: what the product does, who uses it, and how a school day-to-day would use it
- **Technical**: architecture, tenancy, RBAC, APIs, and how each module actually works

---

## 1. In one page

ERPLMS is a **SaaS-style school ERP** (enterprise resource planning) for education.

| Question | Answer |
|----------|--------|
| Who is it for? | School groups, trusts, or education companies that operate one or more schools |
| What does it replace? | Spreadsheets and disconnected tools for admissions, fees, attendance, timetable, and exams |
| How is access controlled? | Invite-only accounts, roles, and permissions. Users only see what they are allowed to see |
| How are schools isolated? | Every record belongs to an organization and usually a school. One tenant cannot see another’s data |
| What is a “session”? | An academic year (for example `2026–27`). Classroom work happens inside a session |

**Typical story**

1. Platform Super Admin creates an **Organization Owner**.
2. Owner logs in at a branded URL (`/o/{org-slug}/login`), adds **schools**, and invites **staff**.
3. For each school, they open an **academic year**.
4. Staff admit students, assign fee plans, take attendance, build timetables, and collect payments.
5. Students and parents log in with limited views (for example fees and timetable).

---

## 2. Who uses it

| Role | Everyday language | What they do |
|------|-------------------|--------------|
| **Super Admin** | Platform operator | Creates organization owners, lists organizations, can suspend an organization |
| **Organization Owner** | Trust / group head | Owns all schools in the org, configures permissions, adds campuses and org staff |
| **Organization Admin** | Group operations | Similar to owner for schools and staff; slightly fewer org-level powers by default |
| **Organization Staff** | Group observer | Mostly read-only across schools |
| **School Admin** | Principal / campus admin | Full school operations inside that campus |
| **Academic Coordinator** | Academic head | Years, classes, students, subjects, timetable, exams |
| **Teacher** | Teacher | See classes/students, take attendance, view timetable and exams |
| **Accountant** | Accounts | Students, parents, fee plans, collect payments, print receipts |
| **Staff** | Non-teaching staff | Limited read of academics, students, fees, attendance |
| **Student** | Student | Own timetable, exams, and fees |
| **Parent** | Guardian | Linked children: fees, timetable, exams |

A user is scoped to **either the whole organization or one school**, not both at once.

---

## 3. How the world is structured

```text
Platform (Super Admin)
  └── Organization  (login: /o/{slug}/login)
        └── School (campus)
              └── Academic year / session  (e.g. 2026–27)
                    └── Classes → Sections
                    └── Students, teachers, staff, parents
                    └── Fees, attendance, timetable, exams
```

**Plain language**

- An **organization** is the customer (a school group).
- A **school** is one campus under that group.
- An **academic year** is a working year. Opening it is like opening that year’s classroom workspace.
- **Classes** (Grade 5) have **sections** (A, B). Students enroll in a class + section for that year.

**Technical notes**

- Multi-tenancy is **row-level**: tables carry `organizationId` and/or `schoolId`.
- There is no public registration. Super Admin is seeded. Everyone else is provisioned in-app.
- Organizations can be `ACTIVE` or `SUSPENDED`. Suspended orgs cannot log in (except Super Admin).

---

## 4. What people actually do (by portal)

### 4.1 Login

| Screen | Path | Who |
|--------|------|-----|
| Universal login | `/login` | Super Admin and anyone who knows the global URL |
| Org-branded login | `/o/:orgSlug/login` | Staff of that organization (logo / colors if set) |

After login, the app sends the user to the right home:

| Access level | Lands on |
|--------------|----------|
| `PLATFORM` | `/super` |
| `ORGANIZATION` | `/org` |
| `SCHOOL` | `/org/schools/{schoolId}` |
| `SESSION` | `/s/{schoolId}/a/{yearId}/…` |

**How it works (technical)**

- `POST /api/auth/login` with email + password. Optional `orgSlug` forces membership in that org.
- Access JWT is returned in the JSON body (frontend stores it in `localStorage`).
- Refresh token is an **httpOnly cookie** (`refreshToken`, path `/api/auth`, 30-day absolute lifetime).
- Each `/api/auth/refresh` **rotates** the refresh token (new hash in Postgres, write-through to Redis when available). Reuse of an old refresh token revokes the whole token family.
- Frontend fetch wrapper intercepts `401`, silently refreshes (single-flight), and retries once.
- Passwords are hashed with bcrypt. JWT includes `accessLevel`, `organizationId`, `schoolId`, `academicYearId`, `roleCodes`, and `permissions`.
- `POST /api/auth/context` is called when opening an academic year so the token becomes session-scoped (does not rotate the refresh token).

### 4.2 Super Admin portal (`/super`)

**Product**

- See all organizations (name, slug, school count, member count).
- Create an **organization owner** (person + organization in one step).
- Activate or **suspend** an organization.
- Copy the org’s branded login path `/o/{slug}/login`.

**How it works**

- `GET /api/organizations`: list (Super Admin only).
- `POST /api/organizations/owners`: create owner user, org, membership `OWNER`, clone org + school-default roles.
- `PATCH /api/organizations/:id/status`: `ACTIVE` / `SUSPENDED`.
- Also available as API (no full UI yet): `GET /api/users`, `GET|POST /api/plans`.

### 4.3 Organization portal (`/org`)

**Schools**

- Card grid of campuses with student / teacher / session counts.
- Add a school (name, code, address, branding colors, principal, board type).
- Open a school to manage **academic years**.

**Staff & roles**

- Invite organization staff and assign `ORG_ADMIN` or `ORG_STAFF`.
- School-scoped users appear in the same area when the viewer is a school user.

**Permissions (RBAC)**

- Edit the permission matrix for org roles and **school default** roles.
- Edit **per-school** role matrices (Grade-school Admin, Teacher, Accountant, …).
- Changing **defaults** does **not** rewrite roles already cloned onto existing schools.

**Academic years**

- Create a year (`2026–27`, dates, `DRAFT` / `ACTIVE` / `ARCHIVED`).
- Change status.
- **Open session** → JWT context updates → classroom workspace.

### 4.4 Session workspace (`/s/:schoolId/a/:academicYearId`)

This is the school’s year-specific operating system. The sidebar only shows modules the user has permission to read.

---

## 5. Feature catalog

Each feature has a **plain-language** description and a **how it works** note.

### 5.1 Academics

**What it is**  
The academic calendar for a campus: the year, terms (semesters), and an overview of dates and status.

**What you can do**

- See year name, status, start/end dates.
- Create terms (name, code, dates) inside the year.

**How it works**

- Models: `AcademicYear` (`DRAFT` | `ACTIVE` | `ARCHIVED`, `isCurrent`), `Term`.
- Unique per school: `(schoolId, academicYearCode)`.
- APIs: `GET/POST /api/academics/sessions`, `PATCH .../sessions/:id/status`, `GET/POST /api/academics/terms`.
- Permissions: `school.academics.read` / `school.academics.manage`.

### 5.2 Classes & sections

**What it is**  
Grade structure: Class 1, Class 2, … each with sections A, B, C.

**What you can do**

- List classes and their sections.
- Add a class (name + code).
- Add a section under a class.

**How it works**

- `Class` unique on `(schoolId, classCode)`; `Section` unique on `(classId, sectionCode)`.
- Classes belong to the **school** (not only one year). Enrollments bind a student to class+section **for a year**.
- APIs: `GET/POST /api/academics/classes`, `POST /api/academics/sections`.
- Permissions: `school.classes.read` / `school.classes.manage`.

### 5.3 Students (directory, admit, promote)

**What it is**  
The student master list and admission for the current year.

**What you can do**

- Browse the directory (name, class, section, roll number).
- **Admit** a student: personal details, login, class/section/roll number, and one or more **parents** (each with login).
- If that class already has a fee plan, **dues are generated automatically**.
- Promote a student (or bulk promote) into the next year’s class (API).

**How it works**

- `Student` is the person; `StudentEnrollment` is “this student in this year / class / section”.
- Unique: one enrollment per student per year; roll number unique per school per year.
- Enrollment status: `ACTIVE`, `INACTIVE`, `TRANSFERRED`, `GRADUATED`, `EXPELLED`, `DECEASED`, `PROMOTED`.
- Admit (`POST /api/students/admit`) in one transaction:
  1. Create student **User** + `STUDENT` school role + `Student` row.
  2. Create or **link existing parent** (siblings reuse the same parent login).
  3. Create `StudentEnrollment`.
  4. Call fee assignment so class fee lines become `FeeDue` rows.
- Permissions: `school.students.read` / `school.students.manage`.

### 5.4 Teachers

**What it is**  
Teaching staff with logins, plus assignments to classes and subjects.

**What you can do**

- Directory of teachers.
- Add a teacher (creates a login with the school `TEACHER` role).
- Assign as class teacher, to a class/section, or to a subject in a class/section for the year.

**How it works**

- Creating a teacher also creates `User`, `UserRole` (`TEACHER`), `OrganizationMember` (STAFF, that school), and `Teacher`.
- Assignment tables: `TeacherClassAssignment`, `ClassTeacherAssignment` (one class teacher per class+section+year), `TeacherSubjectAssignment`.
- APIs: `GET/POST /api/teachers`, `POST /api/teachers/assignments`.

### 5.5 School staff

**What it is**  
Non-teaching campus staff: office, accountant, academic coordinator, school admin.

**What you can do**

- List staff.
- Add staff with a chosen school role: `STAFF`, `ACCOUNTANT`, `ACADEMIC_COORDINATOR`, `SCHOOL_ADMIN`.

**How it works**

- Same pattern as teachers: user + hashed password + school-scoped role + `Staff` profile.
- `Staff.schoolId` is optional in the schema (org-level staff exist too via organization members).

### 5.6 Parents

**What it is**  
Guardian accounts linked to one or more students.

**What you can do**

- List parents and which children they are linked to.
- Create a parent login and optionally attach a student (`FATHER` / `MOTHER` / `GUARDIAN` / `OTHER`).
- During admit, parents can be created or reused if the email already exists as a parent in that school.

**How it works**

- `Parent` ↔ `Student` via `ParentStudent` (`isPrimary`, relationship).
- Default password if omitted on standalone create: `Parent@123` (admit flow requires a password for new parents).

### 5.7 Subjects

**What it is**  
The school’s subject catalog (Mathematics, English, …).

**What you can do**

- List and add subjects (name + unique code per school).

**How it works**

- `Subject` unique on `(schoolId, subjectCode)`; status `ACTIVE` | `INACTIVE` | `DELETED`.
- Used by teacher-subject assignments and timetable entries.

### 5.8 Fees (core operational module)

This is the most complete operational module.

**What it is (plain language)**  
You define **what a class pays this year** (tuition, annual charges, exam fee, extras). When a student is admitted to that class, the system creates their dues. Accounts collects money; the system **splits the payment** across dues in a fixed order and prints a receipt.

**What you can do**

| Screen | Purpose |
|--------|---------|
| **Class structures** | One fee plan per class per academic year. Lines: Tuition / Annual / Exam / Other. Frequency: monthly, quarterly, or annual |
| **Payments** | Class payment board (month columns, annual, exam, other). Collect payment, exam-only payment, history, printable receipt |
| **My fees** | Student/parent-style view of dues, outstanding, and payment history |

**Fee line types**

| Type | Typical use | Auto-allocated on a normal payment? |
|------|-------------|-------------------------------------|
| Other | Lab, transport, one-off extras | Yes (first among year-level, then monthly) |
| Annual | Yearly charges | Yes (year-level, after Other) |
| Tuition | Monthly / quarterly tuition | Yes (month by month, oldest first) |
| Exam | Exam fee | **No** (only via a dedicated exam payment) |

**Payment waterfall (how money is applied)**

A normal payment is applied in this order:

1. Year-level **Other**, then year-level **Annual**.
2. Then each month (oldest first): that month’s **Other**, then **Tuition**.
3. **Exam** is skipped unless the cashier uses “exam payment”.

If the amount is more than open dues, leftover is stored as `unappliedAmount`.

**Dues generation**

- Monthly lines create one due per calendar month of the academic year (from admission month when known).
- Quarterly: up to four quarters from year start.
- Annual: one due for the year.
- Unique due key: `(studentEnrollmentId, classFeeLineId, periodKey)`.

**How it works (technical)**

- Plan: `ClassFeeStructure` (unique `academicYearId + classId`) + `ClassFeeLine`.
- Assignment: `StudentFeeAssignment` (one structure per enrollment).
- Ledger: `FeeDue` (`PENDING` | `PARTIALLY_PAID` | `PAID` | `CANCELLED`).
- Cash: `FeePayment` + `FeePaymentAllocation`; unique `receiptNumber` per school.
- Modes: `CASH`, `CHEQUE`, `ONLINE`, `CREDIT_CARD`, `DEBIT_CARD`.
- APIs (main):
  - `GET/PUT /api/fees/class-structures`
  - `POST /api/fees/assignments/backfill` (assign existing students in a class)
  - `GET /api/fees/payments/board`
  - `POST /api/fees/payments` and `POST /api/fees/payments/exam`
  - `GET /api/fees/payments/:id/receipt`
  - `GET /api/fees/me`
- Legacy invoice APIs still exist (`/categories`, `/structures`, `/invoices`) but the UI is built around class structures.
- Permissions: `school.fees.read` / `school.fees.manage`.

### 5.9 Timetable

**What it is**  
Bell periods (Period 1 at 08:00, …) and weekly class schedules.

**What you can do**

- Define periods (number, name, start/end time).
- Create a timetable per class + section (+ optional term).
- Add entries: day, period, subject, teacher, optional room.
- Status: `DRAFT` / `PUBLISHED` / `ARCHIVED`.

**How it works**

- Clash check: a teacher cannot be in two classes in the same period on the same day in the same school year.
- Unique slot: `(timetableId, dayOfWeek, periodId)`.
- APIs: `/api/timetable/periods`, `/api/timetable`, `/api/timetable/entries`.

### 5.10 Attendance

**What it is**  
Daily attendance for a class section.

**What you can do**

- Create a session for a date, class, and section.
- Mark each enrolled student: Present, Absent, Leave, Tardy, Early out, Excused.
- List past sessions.

**How it works**

- `AttendanceSession` + `AttendanceRow` (one row per enrollment).
- Session status: `DRAFT` | `PUBLISHED` | `CANCELLED`; can be `locked`.
- Schema also has `AttendanceSummary` (same statuses) for future roll-ups.
- Permissions: `school.attendance.read` / `school.attendance.manage`. Teachers get **manage** by default.

### 5.11 Exams

**What it is**  
Create exams for a class (and optional term) and attach papers (duration, total/passing marks). Online or offline.

**What you can do today in the UI**

- List exams for the year.
- Create an exam and add papers.

**What the data model already supports (API/schema ahead of UI)**

- Paper questions: MCQ or descriptive, with options and correct flags.
- Student submissions (`PENDING` / `SUBMITTED` / `GRADED`) and results (marks, grade, PDF URL, publish status).

**How it works**

- `Exam` (`DRAFT` | `PUBLISHED` | `CANCELLED`), `ExamMode` `ONLINE` | `OFFLINE`.
- APIs in use: `GET/POST /api/exams`, `POST /api/exams/papers`.

### 5.12 Roles & permissions (RBAC)

**What it is**  
A permission catalog and role templates. Each organization gets its own copies. Each new school gets its own copies from the org’s school defaults. Owners can then tune who can do what **without changing other schools**.

**Default school roles**

`SCHOOL_ADMIN`, `ACADEMIC_COORDINATOR`, `TEACHER`, `ACCOUNTANT`, `STAFF`, `STUDENT`, `PARENT`

**Default org roles**

`ORG_OWNER`, `ORG_ADMIN`, `ORG_STAFF`

**How it works**

- Global **system templates** are seeded (`scopeKey` like `system:TEACHER`). Re-seed is upsert and safe.
- On **org create**: clone org roles + school-default templates (`org:{id}:TEACHER`, `appliesToSchoolDefaults`).
- On **school create**: clone school roles from those defaults (`school:{id}:TEACHER`).
- Editing org defaults does **not** rewrite existing schools.
- `ORG_OWNER` cannot be given an empty permission set.
- User has one role assignment set; JWT carries flattened permission codes.
- Audit log on matrix updates (`ORG_ROLE_PERMISSIONS_UPDATED`, `SCHOOL_ROLE_PERMISSIONS_UPDATED`).

**Permission catalog (examples)**

- Platform: `platform.orgs.read` / `create` / `manage`
- Org: `org.schools.*`, `org.staff.*`, `org.rbac.*`, `org.settings.manage`
- School: `school.{academics|classes|students|teachers|staff|subjects|fees|timetable|attendance|exams|parents}.{read|manage}`

Sidebar and routes hide or block screens the user cannot read.

### 5.13 Branding & tenancy extras

- Organization: name, slug, logo, primary/secondary color, contact, address.
- Public branding endpoint: `GET /api/organizations/public/:slug` (used by org login).
- School: logo, banner, favicon, colors, principal, board type.
- Audit log table: action, entity, user, org, JSON metadata.

### 5.14 Plans & subscriptions (platform, API-first)

**What it is**  
SaaS plans (price, duration, features) and per-school subscriptions.

**Status**

- Super Admin can `GET/POST /api/plans`.
- Schema: `Plan`, `Feature`, `PlanFeature`, `SchoolSubscription` (`ACTIVE` | `INACTIVE` | `EXPIRED` | `CANCELLED`).
- No full subscription checkout UI yet.

---

## 6. How a school typically runs a year

This is the intended operating loop (non-technical).

1. **Open the year**: create academic year, set it Active, open the workspace.
2. **Build structure**: classes and sections; subjects; periods.
3. **Set fees**: one fee plan per class (tuition monthly, annual charges, exam fee, extras).
4. **Hire**: add teachers and office staff; assign class teachers and subjects.
5. **Admit**: enroll students with parent logins; dues appear automatically.
6. **Schedule**: publish timetables (clash-checked for teachers).
7. **Daily**: take attendance; collect fees; print receipts.
8. **Exams**: create exams and papers; (later) mark and publish results.
9. **Next year**: promote enrollments; new year’s fee plans; archive the old session.

---

## 7. Architecture (technical)

### 7.1 Repository layout

```text
ERPLMS/
  backend/     Express + TypeScript, Prisma, PostgreSQL
  frontend/    React 19 (Vite) + Tailwind + shadcn/ui
```

### 7.2 Backend layers

```text
HTTP Route → Controller → Service → Repository → Prisma Client → PostgreSQL
```

Not every older module is fully split (some controllers talk to Prisma directly). Newer domains (auth, organizations, academics, students, fees) follow the layered style.

### 7.3 Stack

| Layer | Choice |
|-------|--------|
| API | Node.js 20+, Express 4, TypeScript |
| Validation | Zod |
| ORM | Prisma 6 (`output` to `backend/src/generated/prisma`) |
| Database | PostgreSQL (`pg` driver adapter); optional Redis write-through for sessions |
| Auth | JWT access (15m) + rotating hashed refresh sessions (30d) |
| Security headers | Helmet, CORS with credentials |
| Logging | Morgan |
| UI | React 19, React Router 7, Vite 8, Tailwind 4, Base UI / shadcn |
| Charts (available) | Recharts |

### 7.4 API surface

Base: `/api`

| Path | Purpose |
|------|---------|
| `/health` | Liveness |
| `/auth` | Login, refresh, logout, me, context |
| `/organizations` | Super Admin orgs, owners, org staff, public branding |
| `/schools` | Campuses |
| `/academics` | Sessions, terms, classes, sections |
| `/students` | Students, admit, enroll, promote |
| `/teachers` | Teachers + assignments |
| `/staff` | School staff |
| `/parents` | Parents |
| `/subjects` | Subject catalog |
| `/fees` | Class structures, payments, receipts, legacy invoices |
| `/timetable` | Periods, timetables, entries |
| `/attendance` | Attendance sessions |
| `/exams` | Exams + papers |
| `/rbac` | Catalog, org/school matrices, assignable roles |
| `/users` | Super Admin user list |
| `/plans` | Platform subscription plans |

Envelope: `{ success, message, data }`. Errors go through a central handler (`AppError`).

### 7.5 Auth & tenancy checks

1. `authenticate`: Bearer token or `accessToken` cookie; attach `req.user`.
2. `requirePermission` / `requireAnyPermission` / `requireSuperAdmin`.
3. `assertSchoolAccess` / `assertOrgAccess`: org users may access any school in the org; school users only their `schoolId`.
4. Super Admin bypasses permission and tenant checks.

Access levels: `PLATFORM` (40) > `ORGANIZATION` (30) > `SCHOOL` (20) > `SESSION` (10).

### 7.6 Frontend routing

| Path | Screen |
|------|--------|
| `/login` | Universal login |
| `/o/:orgSlug/login` | Org-branded login |
| `/super` | Organization list |
| `/super/owners/new` | Create owner |
| `/org` | School cards |
| `/org/schools/new` | Add school |
| `/org/schools/:id` | Academic years |
| `/org/staff` | Staff & roles |
| `/org/rbac` | Permission matrices |
| `/s/:schoolId/a/:academicYearId/*` | Session modules |

Protected by `RequireAuth` (optional `superAdmin` or `anyPermission`). Session nav filters by `hasPermission`. Super Admin is treated as having all permissions in the UI.

### 7.7 Important data uniqueness

| Entity | Unique on |
|--------|-----------|
| User | `emailId` |
| Organization | `slug` |
| School | `schoolCode` |
| Role | `scopeKey` |
| Academic year | `(schoolId, academicYearCode)` |
| Class | `(schoolId, classCode)` |
| Enrollment | `(studentId, academicYearId)` and `(schoolId, rollNumber, academicYearId)` |
| Class fee plan | `(academicYearId, classId)` |
| Fee due | `(studentEnrollmentId, classFeeLineId, periodKey)` |
| Receipt | `(schoolId, receiptNumber)` |
| Timetable slot | `(timetableId, dayOfWeek, periodId)` |

---

## 8. Security (share with technical reviewers)

- No self-registration; Super Admin is env-seeded.
- Passwords hashed (bcrypt). Refresh tokens stored hashed in Postgres (source of truth) and cached in Redis when `REDIS_URL` is set. Cookie is httpOnly, `SameSite=lax`, `secure` in production.
- Access token short-lived (default 15 minutes); refresh default 30 days with rotation on every `/auth/refresh`. Stolen-token reuse revokes the token family.
- Redis is optional: if it is unset or down, auth continues from Postgres.
- Permission checks on every mutating/list route that needs them.
- Tenant isolation via `organizationId` / `schoolId` on queries, not only JWT claims.
- Zod validation on inputs; Helmet; CORS origin from env.
- Do not commit `.env`. Do not hand-edit `backend/src/generated/prisma`.
- Default Super Admin credentials exist for local seed only. **Change them in any shared or production environment**.

---

## 9. What is production-ready vs still growing

**Strong today**

- Multi-tenant orgs and schools, invite-only auth, RBAC cloning and matrices
- Academic years and session workspace
- Student admit with parent logins and auto fee assignment
- Class fee plans, waterfall payments, receipts, payment board, “my fees”
- Classes, teachers, staff, subjects, timetable (with clash check), attendance sessions

**Present in API / schema, lighter in UI**

- Exam questions, online submissions, grading, published results
- Platform plans and school subscriptions
- Legacy fee invoices/categories
- OTP table, full audit-log product screens
- Super Admin user list and plans UI

---

## 10. Local run (for engineers)

Prerequisites: **Node.js 20+**, **PostgreSQL**. Redis is optional (`REDIS_URL`).

**Backend**

```bash
cd backend
cp .env.example .env
# DATABASE_URL, JWT secrets, SUPER_ADMIN_*
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run prisma:seed
npm run dev
```

API: `http://localhost:3000` · Health: `http://localhost:3000/api/health`

**Frontend**

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

App: `http://localhost:5173` · `VITE_API_URL` defaults to `http://localhost:3000/api`.

Seed re-run is safe (upsert). After schema changes: `npm run prisma:generate` in `backend`.

---

## 11. Glossary

| Term | Meaning |
|------|---------|
| Organization | Customer / school group |
| Slug | Short URL name, e.g. `acme-schools` → `/o/acme-schools/login` |
| School | One campus |
| Session / academic year | Working year such as 2026–27 |
| Enrollment | Student placed in a class+section for a year |
| Scope | Whether a user is org-wide or locked to one school |
| RBAC | Role-based access control (roles + permission codes) |
| Waterfall | Automatic order in which a fee payment fills dues |
| Receipt | Numbered proof of a collected payment |

---

## 12. Sharing this file

Send this `PRODUCT.md` together with the repo or as a standalone briefing.

- **Leadership / operations**: sections 1-6 and 9
- **Engineers / integrators**: sections 5 (how it works), 7, 8, 10
- **Day-to-day setup commands**: also in `README.md`
