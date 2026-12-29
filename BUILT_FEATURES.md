# ERPLMS — Features Already Built

**Based on:** a scan of the code (`backend/src`, `backend/prisma/schema.prisma`, `frontend/src`) on 27 December 2026, compared against `ERPLMS_Master_PRD_v2.md`. Later work is in `CHANGES.md`; the current picture of the whole application is in `APPLICATION.md`.
**Companion file:** `REMAINING_FEATURES.md` lists what the PRD asks for that is not built yet.

> `PRODUCT.md` is out of date. It doesn't mention billing, entitlements, LMS, AI, operations, imports, notices or the portals, which all exist in code.

Legend: **Full** = backend API + frontend screen · **API** = backend only, no screen found · **Partial** = built, but narrower than the PRD (details in `REMAINING_FEATURES.md`)

---

## 1. Platform, tenancy and admin levels (PRD §4–7)

| Feature | Status | Where |
|---|---|---|
| Hierarchy: Platform → Organization → School → Academic Year → Class → Section → Enrollment | Full | Prisma schema |
| Row-level tenant isolation (`organizationId` / `schoolId` on queries) | Full | `common/tenant.ts`, `common/schoolAccess.ts` |
| Organization status `ACTIVE` / `SUSPENDED` (suspended orgs cannot log in) | Full | `organizations` module |
| Access levels `PLATFORM` > `ORGANIZATION` > `SCHOOL` > `SESSION` | Full | `common/middleware.ts` |
| Organization branding (logo, colours) + public branding endpoint | Full | `GET /organizations/public/:slug` |
| Org-branded login and forgot-password (`/o/:orgSlug/login`) | Full | `LoginPage`, `ForgotPasswordPage` |
| School branding (logo, banner, favicon, colours, principal, board type) | Full | `schools` module, `CreateSchoolPage` |

### Admin levels

| Level | Role | Portal | Controls |
|---|---|---|---|
| App (platform) | `SUPER_ADMIN` | `/super` | Organizations, owners, plans, billing, module entitlements, platform dashboard, all users, audit log |
| Organization | `ORG_OWNER`, `ORG_ADMIN`, `ORG_STAFF` | `/org` | Own schools, staff, roles and permissions, academic years, plan view |
| School | `SCHOOL_ADMIN` and other school roles | `/s/:schoolId/a/:yearId` | Day-to-day school operations |

**Super Admin protection (verified in code):**
- Created only by the seed script from `.env`. No API creates another Super Admin.
- `SUPER_ADMIN` is a system role (`isSystem: true`, permission `*`). It is never copied into an organization, so organization permission screens cannot see or edit it.
- Assigning, reassigning or removing `SUPER_ADMIN` / `ORG_OWNER` is refused (`PRIVILEGED_ROLE_CODES`).
- Privileged users cannot be deactivated through organization APIs.
- Super Admin status comes only from the role, never from a permission list.

---

## 2. Super Admin portal (PRD §5.1)

| Feature | Status |
|---|---|
| Organization list (name, slug, school count, member count) | Full |
| Create organization owner (owner + organization in one step) | Full |
| Suspend / activate organization | Full |
| Plans list and create | Full |
| Billing: issue invoice, list, void | Full (`SuperBillingPage`) |
| Assign plan to organization, school module overrides, bootstrap catalog | Full |
| Platform dashboard | Full (`GET /dashboard/platform`) |
| All-users list | Full |
| Activity record with filters and paging | Full |

---

## 3. Organization portal (PRD §6)

| Feature | Status |
|---|---|
| Overview, Schools, Fees, Attendance, Exams, Staff, Roles, Plan and Activity pages (`GET /org-reports/*`) | Full |
| School cards with student / teacher / session counts | Full |
| Add school, edit school | Full |
| Academic years: create, change status, open session | Full |
| Organization staff: invite, change role, deactivate / reactivate | Full |
| Users page with stats | Full |
| Permission matrices: org roles, school default roles, per-school roles | Full |
| Plan page (shows the organization's plan and modules) | Full (`OrgPlanPage`) |
| The organization's own billing invoices, with Pay and Print | Full (`OrgPlanPage`) |

---

## 4. Subscriptions and entitlements (PRD §8–15, §34–37)

| Feature | Status | Notes |
|---|---|---|
| Module catalog (`PlatformModule`) | Full | ACADEMICS, STUDENTS, TEACHERS, STAFF, PARENTS, FEES, ATTENDANCE, TIMETABLE, EXAMS, COMMUNICATION, IMPORT, LMS, PARENT_PORTAL, STUDENT_PORTAL, ANALYTICS, AI, TRANSPORT, LIBRARY, HOSTEL, HR, PAYROLL |
| Plan tiers BASIC / STANDARD / PROFESSIONAL / ENTERPRISE | Full | `common/entitlements.ts` |
| Plan → module mapping (`PlanModule`) | Full | |
| Organization subscription (`OrganizationSubscription`) | Full | `activateOrgPlan` |
| School subscription (`SchoolSubscription`) | Full | `ensureSchoolSubscription` |
| School module overrides: enable/disable per school (`SchoolModuleOverride`) | Full | `PUT /entitlements/overrides` |
| Central module resolution (`resolveEnabledModules`) | Full | Platform → Org → School |
| Backend enforcement `requireModule(...)` | Full | Applied to ACADEMICS, STUDENTS, TEACHERS, STAFF, PARENTS, FEES, ATTENDANCE, TIMETABLE, EXAMS, COMMUNICATION, IMPORT, LMS, AI, TRANSPORT, LIBRARY, HOSTEL, HR, PAYROLL |
| Frontend module gating (sidebar / shell knows enabled modules) | Full | `SessionLayout`, `app-shell`, `plan-cards` |
| Entitlements kept separate from RBAC (both checked) | Full | Module check, then permission check |
| Usage meter (`UsageMeter`) | Partial | Used for AI requests only |

---

## 5. SaaS billing (PRD §34)

| Feature | Status |
|---|---|
| Billing invoices, payment links, payments (`BillingInvoice`, `BillingPaymentLink`, `BillingPayment`) | Full |
| Public payment page for billing contacts (`/pay/:token`), rate-limited | Full |
| Mock payment provider (runs only when the mock provider is configured) | Full |
| Razorpay payment links for plan invoices | Built; not yet tried with real Razorpay |

---

## 6. Roles and permissions (PRD §37)

| Feature | Status |
|---|---|
| Permission catalog (`platform.*`, `org.*`, `school.*`) | Full |
| System templates → copied per organization → copied per school | Full |
| Editing defaults does not rewrite existing schools | Full |
| `ORG_OWNER` cannot be given an empty permission set | Full |
| Audit log on matrix changes | Full |
| Students / parents blocked from staff APIs (`denyPortalRoles`) | Full |

---

## 7. Security (PRD §38)

| Feature | Status |
|---|---|
| bcrypt password hashing | Full |
| Short-lived access JWT (15 min) | Full |
| Refresh tokens stored hashed, rotated on every refresh, reuse revokes the token family | Full |
| httpOnly refresh cookie, `secure` in production | Full |
| Optional Redis session cache with Postgres fallback | Full |
| Session / device list and sign out (`GET/DELETE /auth/sessions`) | Full (`DevicesDialog`) |
| Rate limiting on login, refresh, forgot-password, OTP verify, public billing | Full |
| Brute-force protection (`LoginAttempt`, failed-login counting) | Full |
| Forgot password with emailed OTP | Full |
| Zod validation, Helmet, CORS | Full |
| Audit log table + viewer | Full for money, people, roles and sign-in; mark changes are not logged yet |
| Every API requires login, except login/reset, public branding and public payment link | Full |

---

## 8. Core ERP modules (PRD §16)

### Students (§16.1)
| Feature | Status |
|---|---|
| Directory | Full |
| Admission with parent logins in one step; siblings reuse the parent login | Full |
| Automatic fee dues on admission | Full |
| Enrollment, enrollment status changes | Full |
| Promote and bulk promote | Full (`StudentsDirectoryPage`) |
| Move the whole school to the next year, with undo | Full (`YearMovePage`) |
| Roll numbers (unique per school per year) | Full |
| Student 360 page (attendance, fees, exams, board results, documents, timeline) | Partial (`Student360Page`) |
| Student documents: upload, open, delete | Full (`StudentDocuments`) |
| Student timeline from domain events | Partial |

### Parents (§16.2)
| Feature | Status |
|---|---|
| Parent accounts, multiple children, relationship, primary guardian | Full |
| Parent portal (`/portal/parent`) | Full |

### Teachers (§16.3)
| Feature | Status |
|---|---|
| Directory, create teacher with login | Full |
| Class teacher, class/section assignment, subject assignment | Full |
| Teachers grouped by subject | Full (`TeachersPage`) |

### Staff
| Feature | Status |
|---|---|
| School staff with role STAFF / ACCOUNTANT / ACADEMIC_COORDINATOR / SCHOOL_ADMIN | Full |

### Academics (§16.4)
| Feature | Status |
|---|---|
| Academic years, terms, classes, sections, subjects | Full |
| School calendar in every portal | Full (`SchoolCalendarPage`) |

### Attendance (§16.5)
| Feature | Status |
|---|---|
| Daily attendance per section: Present, Absent, Leave, Tardy, Early out, Excused | Full (`AttendanceTakePage`) |
| Absence reports by parents, answered by the class teacher or office | Full (`AbsenceRequestsPage`, `FamilyAbsence`) |
| Attendance and fee payments kept on the device without internet, sent later, never twice | Full (page must be open; `outbox.ts`) |
| Session status, lock | Full |

### Timetable
| Feature | Status |
|---|---|
| Periods, timetable builder, entries (add / edit / delete) | Full (`TimetableBuilderPage`) |
| Teacher clash check | Full |

---

## 9. Fees (PRD §17)

| Feature | Status |
|---|---|
| Class fee structures (Tuition / Annual / Exam / Other; monthly / quarterly / annual) | Full |
| Fee dues generation | Full |
| Payment waterfall, partial payments, unapplied (advance) amount | Full |
| Exam-only payments | Full |
| Receipts (printable, school-level receipt format setting) | Full |
| Payment board and payment history | Full |
| Student / parent "My fees" | Full |
| Concessions (`FeeConcession`) | Full (`FeePaymentPage`) |
| Refunds (`FeeRefund`) | Full (`FeePaymentPage`) |
| Late fees and discounts | Full (`FeeRulesPage`) |
| Online fee payment with Razorpay | Built; not yet tried with real Razorpay |
| Overdue families and one-button app reminders | Full (Fee reports, Overdue) |
| Fee reports: summary, payments, **aging** | Full (`FeeReportsPage`) |
| Assign fee plan to existing students (backfill) | Full |
| Legacy categories / structures / invoices | Full |

---

## 10. Examination (PRD §18)

| Feature | Status |
|---|---|
| Create exams (online / offline mode) and papers | Full (`ExamsWorkspacePage`) |
| Marks entry with validation | Full |
| Result publishing | Full |
| Report card | Full |
| Results pages for staff and students (`ResultsPage`, `MyResultsPage`) | Full |
| Board results (create, publish, delete) | Full (extra, not in the PRD) |

---

## 11. LMS (PRD §19–20)

| Feature | Status |
|---|---|
| Courses, modules, lessons (text content) | Full (`LmsPage`) |
| Enroll a whole class | Full |
| Lesson progress | Full |
| Assignments: create, submit, grade | Full |
| Quizzes: create, attempt | Full |
| Student's own LMS view (`GET /lms/me`) | Full |

---

## 12. Communication (PRD §23)

| Feature | Status |
|---|---|
| Notices (create, list) | Full (`NoticesPage`) |
| In-app notification inbox with read status (`AppNotification`) | Full |
| Automatic messages: absence, payment, overdue fee, results, leave | Full (in the app only) |
| Email (for password-reset OTP) | Full |

---

## 13. Student and parent portals (PRD §24–25)

| Feature | Status |
|---|---|
| Results data and session (`GET /portal/home`, `/portal/session`) | Full |
| Student portal (`/student`) and parent portal (`/parent`) | Full (web) |
| Own fees, results, timetable, exams, notices | Full |
| Home: today, what needs attention, what comes next (`GET /portal/day`) | Full |
| Attendance by month (`GET /portal/attendance`) | Full |
| Lessons, homework and quizzes (`GET /portal/learning`); parents look only | Full |
| Hindi and English on every page | Full |

---

## 14. Events, analytics and AI (PRD §21, §27–31)

| Feature | Status |
|---|---|
| Domain events table (`DomainEvent`) + `emitDomainEvent` helper | Partial: admission, imports, notices, attendance, results, payments, reminders and leave |
| School dashboard (`GET /dashboard/school`) | Full |
| Analytics endpoint (`GET /dashboard/analytics`: enrollments, classes, fee dues, attendance) | Full (`IntelligencePages`) |
| AI assistant `POST /ai/ask` with principal / teacher / parent / student agents | Partial |
| AI usage logging (`AiUsage`) and monthly request meter | Partial |

AI today: builds a short school summary (active students, outstanding fees, attendance %). It calls OpenAI `gpt-4o-mini` when `OPENAI_API_KEY` is set, otherwise it returns a fixed summary.

---

## 15. Operations modules (PRD §33)

| Module | Built |
|---|---|
| Transport | Vehicles, routes, student allocation (`/ops/transport`) |
| Library | Items, issue, return (`/ops/library`) |
| Hostel | Buildings, rooms, allocation (`/ops/hostel`) |
| HR | Employees, leave requests and approval (`/ops/hr`) |
| Payroll | Payroll runs, items, finalize (`/ops/payroll`) |

Each one is gated by its own module entitlement.

---

## 16. Extras not in the PRD

| Feature | Notes |
|---|---|
| Bulk import wizard | Template download, upload, column mapping, validation, row edits, commit, **rollback** (`ImportWizardPage`) |
| Board results | Board exam results per student |
| Command palette | Quick navigation in the frontend |
| Health page | `/api/health` and the frontend `HealthPage` |
