# ERPLMS

Monorepo for the multi-tenant ERPLMS school platform.

- [APPLICATION.md](APPLICATION.md): the whole application, portal by portal and module by module
- [deploy/README.md](deploy/README.md): put it on a server
- [CHANGES.md](CHANGES.md): what was changed, for which feature
- [REMAINING_FEATURES.md](REMAINING_FEATURES.md): what the PRD still asks for

## Hierarchy

```text
Super Admin
  → creates Organization Owner
    → Organization (slug login /o/{slug}/login)
      → many Schools
        → many Academics sessions
          → classroom workspace (classes, students, teachers, …)
```

There is **no public signup**. Super Admin is seeded. Owners and staff are provisioned in-app.

## Structure

```text
ERPLMS/
  backend/     Express + TypeScript layered API + Prisma
  frontend/    React (Vite) + Tailwind + shadcn/ui
```

### Backend layers

```text
Route → Controller → Service → Repository → Prisma Client
```

### API modules

| Path | Purpose |
|------|---------|
| `/api/health` | Health |
| `/api/auth` | Login / refresh / logout / me / password reset (OTP) |
| `/api/organizations` | Super admin org owners, org staff, public branding |
| `/api/schools` | Schools under org |
| `/api/academics` | Sessions, terms, classes, sections |
| `/api/students` | Students + enrollments |
| `/api/teachers` | Teachers + assignments |
| `/api/staff` | School staff |
| `/api/parents` | Parents |
| `/api/subjects` | Subjects |
| `/api/fees` | Categories, structures, invoices |
| `/api/timetable` | Periods, timetables, entries |
| `/api/attendance` | Attendance sessions |
| `/api/exams` | Exams + papers |
| `/api/rbac` | Roles / permissions matrix + assignable roles |
| `/api/users` | Super-admin user list |
| `/api/plans` | Subscription plans (platform) |

## Password reset (OTP over email)

Three calls, no public signup involved:

| Step | Endpoint | Body | Returns |
|------|----------|------|---------|
| 1 | `POST /api/auth/forgot-password` | `{ email }` | masked email, `otpLength`, `expiresInSeconds`, `resendAfterSeconds` |
| 2 | `POST /api/auth/forgot-password/verify` | `{ email, otp }` | `{ resetToken, expiresInSeconds }` |
| 3 | `POST /api/auth/reset-password` | `{ resetToken, newPassword }` *or* `{ email, otp, newPassword }` | `{ ok: true }` |

- Step 1 answers identically whether or not the account exists (no enumeration).
- Codes are stored as SHA-256 hashes, single-use, and invalidated when a new one is issued.
- Limits (env-tunable): `OTP_MAX_ATTEMPTS` wrong guesses per code, `OTP_RESEND_COOLDOWN_SECONDS`
  between sends, `OTP_MAX_PER_HOUR` codes per account per hour, plus IP throttles on the routes.
- A completed reset revokes every session on every device and clears the login lockout counter.
- UI: `/forgot-password` and `/o/:orgSlug/forgot-password`.

### Email delivery

Mail goes through `backend/src/infrastructure/mail` — a `MailTransport` interface with a
Resend HTTP transport (timeout + retry on 429/5xx) and a console transport.

```bash
RESEND_API_KEY=re_xxx                    # empty => codes are printed to the server console
MAIL_FROM="ERPLMS <noreply@yourdomain>"  # domain must be verified in Resend
MAIL_BRAND_NAME=ERPLMS
```

Without a key the flow still works end to end; the OTP is logged instead of emailed.

## RBAC model

- **Global permission catalog** + **system role templates** (seeded; re-seed safe).
- On **organization create**: clones org roles (`ORG_OWNER`, `ORG_ADMIN`, `ORG_STAFF`) and **school default** roles for new campuses.
- On **school create**: clones school roles from org school-defaults.
- Org owner edits matrices at `/org/rbac` (org defaults + per-school). Edits to defaults do **not** rewrite existing schools.
- User scope is **one**: org-wide **or** a single school.
- JWT includes `accessLevel`: `PLATFORM` | `ORGANIZATION` | `SCHOOL` | `SESSION` (session set via `POST /api/auth/context` when opening an academics year).

Landing routes:

| accessLevel | Goes to |
|-------------|---------|
| PLATFORM | `/super` |
| ORGANIZATION | `/org` |
| SCHOOL | `/org/schools/{schoolId}` |
| SESSION | `/s/{schoolId}/a/{yearId}/…` |

## Prerequisites

- Node.js 20+
- PostgreSQL
- Redis 7 (optional; session API cache). Local: `docker compose up -d redis`

## Backend setup

```bash
# optional cache (from repo root)
docker compose up -d redis

cd backend
cp .env.example .env
# set DATABASE_URL, JWT secrets, SUPER_ADMIN_*
# REDIS_URL=redis://127.0.0.1:6379  (leave empty to disable cache)
npm install
npm run prisma:generate
# builds an empty database (with the Super Admin), or adds the new migrations to one in use
npx tsx prisma/prepare-db.ts
npm run dev
```

API: http://localhost:3000  
Health: http://localhost:3000/api/health

Default seeded super admin (override via env):

- Email: `superadmin@erplms.local`
- Password: `SuperAdmin@123`

Useful scripts:

- `npm run prisma:generate` – Prisma client
- `npm run prisma:push` – apply schema directly to DB (`prisma db push`, no migration files)
- `npm run prisma:migrate` – migrate (dev)
- `npm run prisma:seed` – idempotent roles/permissions/super admin
- `npm run build` / `npm start`

## Frontend setup

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

App: http://localhost:5173  
`VITE_API_URL` defaults to `http://localhost:3000/api`.

### App routes

| Path | Role |
|------|------|
| `/login` | Universal login |
| `/o/:orgSlug/login` | Org-branded login |
| `/super` | Super admin org list |
| `/super/owners/new` | Create org owner |
| `/org` | Owner school cards |
| `/org/schools/new` | Add school |
| `/org/schools/:id` | Academics sessions |
| `/org/staff` | Staff & roles |
| `/s/:schoolId/a/:academicYearId/*` | Session workspace |

## Notes

- Multi-tenancy is row-level via `organizationId` / `schoolId`.
- RBAC uses seeded system roles; re-run `prisma:seed` anytime (upsert, non-destructive for links).
- Do not hand-edit `backend/src/generated/prisma`.
- After schema changes: `npm run prisma:generate` in `backend`.
