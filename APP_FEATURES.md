# ERPLMS — Feature Map & Audit Findings

> **Status: all findings below are fixed.** Each heading carries its fix; Part 4 lists the
> deployment steps still required (one migration + a re-seed). Verified against a live
> server — see [Part 5](#part-5--verification).

Multi-tenant School ERP + LMS. Express + TypeScript + Prisma (PostgreSQL, optional Redis cache) on the backend; React 19 + Vite + Tailwind + shadcn/ui on the frontend.

- **Backend layering:** `Route → Controller → Service → Repository → Prisma`
- **Tenancy:** row-level via `organizationId` / `schoolId` (no schema-per-tenant)
- **Auth:** JWT access token (15m, held in memory) + rotating refresh token (30d, httpOnly cookie scoped to `/api/auth`) with reuse detection and a grace window
- **Scale of codebase:** ~130 backend source files across 26 API modules, ~120 frontend files across 45 pages

---

## Part 1 — Critical Bug

### ✅ FIXED — 🔴 CRITICAL — Students and parents could read the entire school's records

**Root cause:** the RBAC model has no "own record only" permission tier. The seeded `STUDENT` and `PARENT` role templates are granted the *same* `school.*.read` permissions that staff use, and nearly every read endpoint authorizes on **school membership alone** (`assertSchoolAccess`), never on "is this row actually yours."

Seeded grants — [prisma/seed.ts:196-210](backend/prisma/seed.ts#L196-L210):

```ts
{ code: "STUDENT", permissions: ["school.timetable.read", "school.exams.read",
    "school.fees.read", "school.attendance.read", "school.lms.read", "school.communication.read"] },
{ code: "PARENT",  permissions: ["school.students.read", "school.fees.read",
    "school.timetable.read", "school.exams.read", "school.attendance.read", ...] },
```

`assertSchoolAccess` only proves the caller belongs to that school — which every student in it does:

```ts
// backend/src/common/schoolAccess.ts:6
export async function assertSchoolAccess(user: AuthUser, schoolId: number) {
  const school = await prisma.school.findUnique({ where: { id: schoolId } });
  if (!school) throw new AppError("School not found", 404);
  if (!user.isSuperAdmin) {
    const orgId = user.organizationId ?? getUserOrgId(user);
    if (school.organizationId !== orgId) throw new AppError("Access denied", 403);
    assertSchoolScope(user, schoolId, school.organizationId);
  }
  return school;
}
```

**Exposed with a plain student/parent login:**

| Endpoint | Guard | What leaks |
|---|---|---|
| `GET /api/fees/reports/summary` | `school.fees.read` only | School-wide collections & outstanding |
| `GET /api/fees/reports/payments` | `school.fees.read` only | Every payment row in the school, paginated & searchable |
| `GET /api/fees/reports/aging` | `school.fees.read` only | Every defaulting family |
| `GET /api/fees/payments/board` | `school.fees.read` only | Per-student month-by-month fee ledger for a whole class |
| `GET /api/fees/class-structures` | `school.fees.read` only | Full fee schedule |
| `GET /api/exams/report-card?enrollmentId=N` | `school.exams.read` only | Any classmate's marks + attendance %, by enumerating `enrollmentId` |
| `GET /api/students` and `GET /api/students/:id/360` | `school.students.read` (PARENT holds it) | Full student directory; 360 profile = fees, attendance, exams, documents, timeline |

Verified call sites — none of these narrow by actor:

- [fees.service.ts:1347](backend/src/modules/fees/fees.service.ts#L1347), [:1420](backend/src/modules/fees/fees.service.ts#L1420), [:1532](backend/src/modules/fees/fees.service.ts#L1532) — `reportSummary` / `reportPayments` / `reportAging`, each opens with `await assertSchoolAccess(user, schoolId)` and nothing else
- [fees.service.ts:679](backend/src/modules/fees/fees.service.ts#L679) — `paymentBoard`, same
- [students.service.ts:199](backend/src/modules/students/students.service.ts#L199) — `list`, same
- [exams.routes.ts:229-243](backend/src/modules/exams/exams.routes.ts#L229-L243) — `reportCard` loads the enrollment by raw id, then calls `assertSchoolAccess(req.user!, enrollment.schoolId)` — i.e. it authorizes against *the target row's own school*, which always succeeds for a same-school caller

**Why this is a bug and not a design choice:** the correct check already exists in this codebase and is applied in exactly two places.

```ts
// backend/src/modules/fees/fees.service.ts:1099
private async assertEnrollmentReadable(user: AuthUser, enrollment: {...}) {
  if (user.isSuperAdmin) return;
  if (user.permissions.includes("school.fees.manage")) return;
  const student = await prisma.student.findFirst({ where: { userId: user.id, schoolId: enrollment.schoolId } });
  if (student && student.id === enrollment.studentId) return;
  const parent = await prisma.parent.findFirst({ ... });
  if (parent?.parentStudents.some((ps) => ps.studentId === enrollment.studentId)) return;
  if (user.permissions.includes("school.fees.read") && !student && !parent) return;
  throw new AppError("Access denied", 403);
}
```

It guards `paymentHistory` and `getReceipt` — and only those. `assertEnrollmentActor` in [schoolAccess.ts:26](backend/src/common/schoolAccess.ts#L26) is a second, near-identical helper that is barely used. The `/api/portal/home` endpoint is also correctly self-scoped (it resolves the caller's own `Student`/`Parent` row). So the intended model is clear; the staff-facing APIs simply were never brought in line with it, and the student/parent roles were handed staff-grade permissions to make the shared UI pages render.

**Impact:** every family's fee balance, arrears, marks, and contact details in a school are readable by any student or parent account there. For an Indian K-12 ERP this is a serious privacy breach involving minors, and the fee-arrears data is directly sensitive.

**The fix, in three layers.** The permission split alone would have worked, but any org
owner can undo it from the RBAC matrix editor, so the runtime guards deliberately do not
depend on it.

**1. A self-service permission tier.** Five new codes — `school.fees.read.own`,
`school.exams.read.own`, `school.attendance.read.own`, `school.timetable.read.own`,
`school.students.read.own` — now carry the STUDENT and PARENT templates
([prisma/seed.ts](backend/prisma/seed.ts)); the broad codes stay with staff. The seed also
**reconciles** system templates now: it deletes permission links no longer in the
definition, so a revoked grant actually disappears on re-seed instead of surviving forever.
Migration `20260820120000_self_service_permission_tier` repairs the roles already
provisioned — the system template plus every org and school clone.

**2. A router-level gate that ignores the permission matrix entirely.** `denyPortalRoles`
([common/middleware.ts](backend/src/common/middleware.ts)) rejects any caller holding a
STUDENT or PARENT role code on the staff-only routers, mounted in
[routes/index.ts](backend/src/routes/index.ts). `assertStaffActor` applies the same rule at
the service layer for the fee reports, the payment board and the student directory.
Re-granting `school.fees.read` to the STUDENT role no longer reopens anything.

**3. One shared record-level rule.** `assertEnrollmentReadable` and `assertEnrollmentActor`
are unified in [common/schoolAccess.ts](backend/src/common/schoolAccess.ts) around
`assertStudentReadable`, which resolves the caller's own student/guardian links **before**
consulting any permission — so an account that is a student here can never widen its reach
by also holding a staff code. It is now called from `exams.reportCard`, `students.get` (and
therefore `get360`), and the fee payment-history and receipt endpoints.

Student and parent accounts keep `/api/portal/home`, `/api/fees/me`, published notices, and
LMS (already enrollment-guarded via `assertEnrollmentActor`). A new `GET /api/portal/session`
serves the workspace header for them, since `/api/academics/sessions/:id` is now staff-only.

---

## Part 2 — Other Findings

### ✅ FIXED — 🟠 HIGH — Unauthenticated endpoint activated a paid subscription for free

`POST /api/billing/public/mock-pay/:token` is mounted with **no auth, no rate limit, and no check that the billing provider is actually the mock** — [billing.routes.ts:87](backend/src/modules/billing/billing.routes.ts#L87):

```ts
router.get("/public/:token", asyncHandler(c.publicLink));
router.post("/public/mock-pay/:token", asyncHandler(c.mockPay));
```

`mockPay` marks the invoice `PAID`, writes a `BillingPayment` row with `providerPaymentId: "mock_pay_…"`, and calls `activateOrgPlan(...)` — [billing.service.ts:177-241](backend/src/modules/billing/billing.service.ts#L177-L241). Setting `BILLING_PROVIDER=razorpay` does not help: `RazorpayPaymentProvider.createPaymentLink` is a stub that delegates to the mock provider and just relabels the result — [payment-provider.ts:38-45](backend/src/modules/billing/payment-provider.ts#L38-L45). The token is 24 random bytes so it is not guessable, but it is distributed over WhatsApp ([billing.routes.ts:31](backend/src/modules/billing/billing.routes.ts#L31)); anyone who receives or forwards the link gets the plan without paying.

**Fixed.** `mockPay` now refuses unless `BILLING_PROVIDER=mock` **and** the link itself was
issued by the MOCK provider, and both public routes are rate limited to 30 requests per IP
per 15 minutes so the token space cannot be probed.
`RazorpayPaymentProvider.createPaymentLink` no longer falls back to a mock link — it throws
a 501. That fallback was what made `BILLING_PROVIDER=razorpay` a false sense of safety; an
unimplemented payment provider must not look like a working one. Selecting razorpay now
fails loudly at invoice issue, which is the correct signal to finish the integration.

### ✅ FIXED — 🟠 HIGH — Module entitlements were bypassable via a query parameter

`extractSchoolId` prefers `req.query.schoolId` over `req.body.schoolId` — [entitlements.ts:304](backend/src/common/entitlements.ts#L304):

```ts
export function extractSchoolId(req: Request): number | null {
  const q = req.query.schoolId ?? req.body?.schoolId ?? req.params.schoolId;
  ...
}
```

`requireModule` runs at the route layer using that value, while the service later uses `body.schoolId` for the actual write. So on any POST that carries `schoolId` in the body, appending `?schoolId=<some ENTERPRISE school id>` satisfies `requireModule` while the operation executes against the caller's own BASIC-plan school. Every gated module (LMS, EXAMS, TIMETABLE, AI, TRANSPORT, LIBRARY, HOSTEL, HR, PAYROLL) can be unlocked this way.

Separately, `FEES`, `STUDENTS`, `PARENTS`, `TEACHERS`, `STAFF`, `ACADEMICS`, and `SUBJECTS` routes carry **no** `requireModule` at all, so those module entitlements are unenforced.

**Fixed.** `extractSchoolId` now prefers the body, falls back to query then params, and
**rejects the request with a 400 when body and query disagree** — the mismatch *is* the
attack, so silently resolving it either way would be guesswork. `requireModule` was also
added to the previously ungated routers: `FEES`, `STUDENTS`, `PARENTS`, `TEACHERS`, `STAFF`,
and `ACADEMICS` (which covers subjects).

### ✅ FIXED — 🟡 MEDIUM — Static `/uploads` mount shadowed its own auth guard

[app.ts:25-30](backend/src/app.ts#L25-L30):

```ts
app.use("/uploads/imports", authenticate, express.static(path.resolve(config.uploadDir, "imports")));
app.use("/uploads", express.static(path.resolve(config.uploadDir)));
```

The second mount serves the *parent* of the directory the first mount protects. The ordering holds for the exact path, but it makes the guard depend on route-matching subtleties (case-insensitive `app.use` matching, percent-encoding) rather than on an explicit deny. Uploaded import files contain student PII.

**Fixed.** Both static mounts are gone. Nothing in the frontend referenced `/uploads` and
the only writer was the multer import upload, so the mounts served no purpose beyond the
exposure. Import files now download through `GET /api/imports/:id/file`, which loads the job,
checks the caller against the job's school, and resolve-and-verifies the path against the
upload root so a tampered row cannot become an arbitrary-file read.

### ✅ FIXED — 🟡 MEDIUM — Access token in `localStorage`

The JWT sat in `localStorage` — readable by any XSS, and left behind after the tab closed.
The refresh token was already handled correctly (httpOnly, `secure` outside dev,
`sameSite: lax`, path-scoped to `/api/auth`) —
[auth.controller.ts:6-14](backend/src/modules/auth/auth.controller.ts#L6-L14).

**Fixed.** The access token now lives in a module-level variable in
[lib/api.ts](frontend/src/lib/api.ts), and any token written by an earlier build is deleted
from `localStorage` on load. No reload regression: `AuthProvider` already bootstrapped
through `silentRefresh()` when no token was present, and `SessionLayout` re-establishes the
SESSION-level claim from the route, so a hard refresh inside a session workspace still lands
in the right context.

### ✅ FIXED — 🔵 LOW — Tenant check read a column the token doesn't use

`resolveSessionClaims` validates the requested academic year against `user.organizationId` / `user.schoolId` (the `User` table columns) — [auth.service.ts:378-383](backend/src/modules/auth/auth.service.ts#L378-L383) — while `buildAuthPayload` derives the token's org from `OrganizationMember` first ([auth.service.ts:66-71](backend/src/modules/auth/auth.service.ts#L66-L71)). Today every user-creation path sets both columns, so the guard holds. But if a membership-only user is ever created, `POST /api/auth/context` would issue a SESSION token for **another tenant's** academic year. **Fixed.** A single `resolveUserTenancy` helper now owns the membership-first precedence,
and both `buildAuthPayload` and `resolveSessionClaims` read tenancy through it, so the guard
and the claims cannot drift. The check also fails closed when no organization can be
established, rather than skipping.

### ✅ FIXED — 🔵 LOW — Non-atomic billing invoice numbering

`nextInvoiceNumber` did read-max-then-increment with no lock. `invoiceNumber` is `@unique`,
so the data was never corrupted, but two concurrent issues would make one request fail.

**Fixed.** Allocation now takes a `pg_advisory_xact_lock` keyed on the year and — the part
that actually matters — allocates the number *inside the same transaction as the insert*.
An advisory transaction lock releases on commit, so allocating in its own transaction would
have left the race exactly where it was. (Fee *receipt* numbering was already correct, via
an atomic `UPDATE … RETURNING` — [fees.repository.ts:320-343](backend/src/modules/fees/fees.repository.ts#L320-L343).)

### Verified-clean (checked, no issue found)

- Fee payment allocation takes a `SELECT … FOR UPDATE` row lock before the waterfall and recomputes inside the transaction — [fees.service.ts:776-790](backend/src/modules/fees/fees.service.ts#L776-L790)
- Refresh-token rotation: reuse detection revokes the whole family and audit-logs it; grace window is bounded; hash comparison is constant-time — [auth.service.ts:257-302](backend/src/modules/auth/auth.service.ts#L257-L302), [jwt.ts:56-65](backend/src/common/jwt.ts#L56-L65)
- Login throttling: 8 failures per email per 15 minutes, plus route-level rate limits
- Production refuses to boot on default JWT secrets — [config/index.ts:37-44](backend/src/config/index.ts#L37-L44)
- Only two raw SQL sites exist; both use tagged-template parameter binding (no injection)
- `/api/portal/home` is correctly self-scoped for students and parents
- Error handler leaks internals only when `NODE_ENV=development`
- Cross-org isolation on `assertSchoolAccess` is sound — the bug in Part 1 is *within* a school, not across organizations

---

## Part 3 — Feature Inventory

### Tenancy hierarchy

```
Super Admin (seeded, no public signup)
 └─ Organization Owner
     └─ Organization  (branded login at /o/{slug}/login)
         └─ Schools
             └─ Academic Years (sessions)
                 └─ Session workspace: classes, students, fees, exams, …
```

Access levels carried in the JWT: `PLATFORM` → `ORGANIZATION` → `SCHOOL` → `SESSION`. Entering an academic year calls `POST /api/auth/context`, which re-issues the token at SESSION level.

### Platform / Super Admin

| Feature | API | UI |
|---|---|---|
| Organization list & status (suspend/reactivate) | `/api/organizations` | `/super/organizations` |
| Create organization + owner in one transaction (seeds RBAC) | `POST /api/organizations/owners` | `/super/owners/new` |
| Subscription plan catalog | `/api/plans` | `/super/plans` |
| Billing: issue invoice, payment link, WhatsApp share, void | `/api/billing` | `/super/billing` |
| Complimentary / trial activation | `POST /api/billing/issue` | — |
| Global user list | `/api/users` | `/super/users` |
| Platform audit log | `/api/users/audit` | `/super/audit` |
| Entitlement bootstrap & per-school module overrides | `/api/entitlements` | — |
| Platform dashboard | `/api/dashboard/platform` | `/super` |

### Organization level

| Feature | API | UI |
|---|---|---|
| School directory & creation (seeds school RBAC roles) | `/api/schools` | `/org/schools`, `/org/schools/new` |
| Academic year list per school | `/api/academics/sessions` | `/org/schools/:schoolId` |
| Org staff provisioning (`ORG_ADMIN`, `ORG_STAFF`) | `/api/organizations/members` | `/org/staff` |
| User directory, stats, deactivate/reactivate | `/api/organizations/users` | `/org/users` |
| RBAC matrix editor — org roles + per-school roles | `/api/rbac` | `/org/rbac` |
| Subscription & invoice view | `/api/billing/org/mine` | `/org/plan` |
| Org dashboard | `/api/dashboard/org` | `/org` |
| Public org branding (logo, colors) for the login page | `GET /api/organizations/public/:slug` | `/o/:slug/login` |

### School session workspace — `/s/:schoolId/a/:academicYearId/*`

**Academics** — academic years with status, terms, classes, sections, subjects.

**Students** — directory with search; single admission and a full admit flow that creates student + parent users, roles, and enrollment atomically; enrollment promotion (single and bulk) across academic years; **Student 360** aggregating fees, attendance, exam results, documents, and a timeline.

**Teachers / Staff / Parents** — provisioning with auto-created login + scoped role, teacher–subject–class assignments, parent↔student links with primary-guardian flag.

**Fees** (the deepest module, ~1,600 LOC of service logic)
- Class fee structures with typed lines: `TUITION`, `ANNUAL`, `EXAM`, `OTHER`
- Automatic due generation across the academic year's months, plus backfill for existing enrollments
- **Payment waterfall**: year-level dues first (Annual, then one-time Other), then month-by-month oldest-first; exam dues are never auto-allocated
- Row-locked, transactional payment recording with per-due allocation records and unapplied-amount tracking
- Atomic per-school receipt numbering (`RCP-{school}-{year}-{000001}`)
- Concessions and refunds
- Receipt printing in three formats — `THERMAL_80`, `A4`, `A4_HALF` — with per-school header/GSTIN settings
- Reports: collection summary by class, searchable payment register, arrears aging buckets
- `/my-fees` self-service view for students and parents
- Legacy fee category / invoice APIs retained alongside the new model

**Attendance** — per class-section-date sessions with per-student rows; unique constraint prevents duplicate sessions.

**Timetable** — period definitions, weekly grids per class-section, entry CRUD with teacher/subject/period binding.

**Exams** — exams, papers, mark entry, publish workflow (results hidden until `PUBLISHED`), report cards combining marks with attendance percentage.

**LMS** — courses, modules, lessons, per-lesson progress tracking, class enrollment, assignments with submission and grading, quizzes with attempts.

**Import & migration** — a staged wizard: upload → column mapping → validation → row-level correction → commit → rollback. Optionally auto-creates student and parent logins with generated temporary passwords, and tracks created user ids so a rollback can undo them.

**Communication** — notices with publish state, plus a per-user in-app notification inbox with read tracking.

**Operations** — Transport (vehicles, routes, student allocation), Library (catalog, issue/return), Hostel (buildings, rooms, bed allocation), HR (employees, leave requests and decisions), Payroll (salary runs with finalize step).

**Analytics & AI** — school analytics dashboard; AI endpoints wired for OpenAI/Gemini keys, gated by `school.ai.use` and the `AI` module.

**Portals** — dedicated self-scoped student and parent portal pages (`/api/portal/home`), plus `/api/portal/session` for the workspace header. These plus `/api/fees/me` are the *only* school-data surfaces a student or parent account can reach; every staff router refuses them outright.

### Cross-cutting

- **RBAC:** global permission catalog (62 codes, including the five `.own` self-service codes) + 10 system role templates. Creating an org clones org roles *and* school-default templates; creating a school clones from those org defaults. Editing org defaults deliberately does **not** rewrite existing schools. Role scope keys: `system:{CODE}` / `org:{id}:{CODE}` / `school:{id}:{CODE}`. Seeding is idempotent.
- **Entitlements:** 21 modules across four plan tiers (BASIC / STANDARD / PROFESSIONAL / ENTERPRISE) with per-school overrides; enforced by `requireModule` middleware (see the HIGH finding above for gaps).
- **Caching:** optional Redis with keyed invalidation for student rosters, fee structures, and dashboards; the app degrades gracefully to Postgres-only when `REDIS_URL` is empty.
- **Audit & events:** `writeAuditLog` and a `DomainEvent` stream with an actor relation.
- **i18n:** English and Hindi locale bundles.
- **Theming:** light/dark/system, persisted per user (`users.themePreference`) and echoed in the auth profile.
- **UI kit:** ~60 shadcn/ui components, command palette, breadcrumbs, notification inbox, stat cards, plan cards.

### Data model

50+ Prisma models. Notable groupings: `User`/`OrganizationMember`/`Role`/`Permission`/`UserRole`/`RolePermission`; `Organization`/`School`/`AcademicYear`/`Term`/`Class`/`Section`/`Subject`; `Student`/`StudentEnrollment`/`Parent`/`ParentStudent`/`Teacher`/`Staff`; `ClassFeeStructure`/`ClassFeeLine`/`FeeDue`/`FeePayment`/`FeePaymentAllocation`/`FeeConcession`/`FeeRefund`; `Exam`/`ExamPaper`/`ExamSubmission`/`ExamResult`; `Plan`/`Module`/`PlanModule`/`OrganizationSubscription`/`SchoolSubscription`/`SchoolModuleOverride`; `BillingInvoice`/`BillingPaymentLink`/`BillingPayment`; `Session`/`LoginAttempt`/`OtpVerification`/`AuditLog`/`DomainEvent`.

Eleven checked-in migrations, most recently `20260820120000_self_service_permission_tier`.

---

## Part 4 — Deployment Steps

The code changes are complete. Two things still have to be run against each database:

1. **Apply the RBAC repair migration** — `backend/prisma/migrations/20260820120000_self_service_permission_tier`. It strips the broad read codes from every existing STUDENT/PARENT role and grants the `.own` codes in their place. It is idempotent.
   - Caveat for this repo's dev database: it was created with `prisma db push`, so it has **no migration history** — `prisma migrate deploy` there would try to replay all eleven migrations against existing tables and fail. Either baseline the history first (`prisma migrate resolve --applied <name>` for each earlier migration) or run this one migration's SQL directly.
2. **Re-seed** — `npm run prisma:seed`. Upserts the five new permission codes and reconciles the system templates.

After that, existing access tokens still carry the old permission array until they expire
(15 minutes) or the user refreshes. The runtime guards already reject those tokens — that is
exactly what [Part 5](#part-5--verification) tests — so this is cleanup, not a window of
exposure.

One follow-up is deliberately **not** done, because it is a feature rather than a fix:
Razorpay is still unimplemented. It now fails loudly instead of silently minting
free-to-settle mock links, so `BILLING_PROVIDER=razorpay` cannot be used until a
signature-verified webhook exists.

---

## Part 5 — Verification

Run against a live server on the project database, using a token minted for a real STUDENT
user but **deliberately carrying the pre-fix broad permission set** — so this exercises the
runtime guards, not just the reseeded data.

Blocked, 12 of 12, all returning `403 Student and parent accounts can only view their own records`:

| Endpoint | What it used to return |
|---|---|
| `GET /fees/reports/summary` | school-wide collections |
| `GET /fees/reports/payments` | every payment in the school |
| `GET /fees/reports/aging` | every defaulting family |
| `GET /fees/payments/board` | whole-class fee ledger |
| `GET /fees/class-structures` | full fee schedule |
| `GET /students` | student directory |
| `GET /students/:id/360` | another student's full profile |
| `GET /exams/report-card` | another student's marks |
| `GET /fees/payments/history` | another student's payments |
| `GET /dashboard/school` | school dashboard |
| `GET /staff` | staff directory |
| `GET /rbac/permissions` | permission catalog |

Still working for that same student, 5 of 5: `/fees/me`, `/portal/home`, `/portal/session`,
`/entitlements/me`, `/notices`.

Still working for staff, 10 of 10: every endpoint in the blocked table returns 200 for an
account holding the same `school.fees.read` code. That is the part worth noting — it
confirms the data really is served through those routes, and that only the portal-role guard
now stands between a student and it.

Also verified:

- Conflicting `schoolId` in query vs body → `400 Conflicting schoolId in query and body`.
- `BILLING_PROVIDER=razorpay` → the provider throws 501, and `mockPay` refuses before any
  token lookup. Under `mock` both still work normally.
- `/uploads/` and `/uploads/imports/` → 404, no static mount.
- The seven newly module-gated routers → 200 for staff (no regression from `requireModule`).
- The repair migration was executed against the live data inside a **rolled-back**
  transaction: all six STUDENT/PARENT roles (`system:*`, `org:2:*`, `school:1:*`) went from
  four or five broad read grants each to zero, holding only `.own` codes. Live data was left
  untouched.

Both projects typecheck clean (`tsc --noEmit` / `tsc -b`), and `oxlint` reports no new
warnings.
