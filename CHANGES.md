# Changes

What was changed, for which feature. Newest first. Everything is on the `main` branch.

**Database:** none of this work changed a table. It has been run only on local test databases. See "To do on the live database" at the end.

---

## 29 December 2026

### Analytics follows the plan
- **What:** a school without Analytics in its plan can no longer read those figures through the API. The menu already hid the page.
- **Where:** `backend/src/modules/dashboard/dashboard.routes.ts`

### Fee reminders
- **What:** Fee reports has an **Overdue** tab: every family past a due date, most owed first. One button reminds them in the app. A family is reminded at most once in 7 days, and families without a login are marked "call them".
- **Where:** `backend/src/modules/fees/fee-reminders.ts`, `frontend/src/pages/session/OverdueFees.tsx`

### Activity record
- **What:** a readable list of who did what, with filters and pages. The owner sees only their organization at `/org/activity`. The Super Admin sees all at `/super/audit`, where a list of raw codes used to be.
- **Where:** `backend/src/common/activity.ts`, `frontend/src/pages/ActivityPage.tsx`, `frontend/src/lib/activity.ts`

### Money actions are recorded
- **What:** payments, refunds, concessions, invoices marked paid, and leave decisions now go into the activity record with the person, amount and reason.
- **Where:** `backend/src/modules/fees/fees.service.ts`, `backend/src/modules/hr/hr.routes.ts`

### Automatic messages to families and staff
- **What:** absence, correction, payment, results, leave request and leave decision now create a message in the bell. Clicking it opens the right page. Saving the same register or publishing the same exam twice does not repeat it.
- **Where:** `backend/src/common/notify.ts`, `frontend/src/lib/notification-link.ts`, `frontend/src/components/notification-inbox.tsx`

### Signed-in devices
- **What:** account menu > Signed-in devices, in every portal. Sign out one device or all others.
- **Where:** `frontend/src/components/devices-dialog.tsx`, `backend/src/modules/auth/`

### Owner portal: Staff, Roles, Plan
- **What:** add people, change their role, turn sign-in on or off; choose what a role can do in plain words; see the plan, pay and print invoices.
- **Where:** `OrgStaffPage`, `OrgRbacPage`, `OrgPlanPage` in `frontend/src/pages/org/`

### Owner portal: Fees, Attendance, Exams
- **What:** each page compares the schools, names the one that is behind and links to it.
- **Where:** `frontend/src/pages/org/`, `frontend/src/components/portal/report-kit.tsx`, `backend/src/modules/org-reports/`

### Security fix: permissions stay at their own level
- **What:** a school admin could give a school role organization-level rights. The API now refuses this.
- **Where:** `backend/src/modules/rbac/rbac.routes.ts`

### New roles: Librarian, HR manager, Receptionist
- **What:** each has only what the job needs. Plain **Staff** now sees only their own leave, payslips, books and notices; before, a guard could open student records. Staff get a home page made for them.
- **Where:** `backend/prisma/role-templates.ts`, `backend/prisma/apply-role-update.ts`, `frontend/src/pages/me/MyDayPage.tsx`, `frontend/src/lib/access.ts`

### One look for the whole application
- **What:** the black, yellow and white colours of the owner portal are used in every portal, in light and dark. Colours live in one file.
- **Where:** `frontend/src/styles/theme.css`, `frontend/src/components/app-shell.tsx`

### Schools pages
- **What:** list of schools with a plain status, a page for one school, and a form to add one.
- **Where:** `frontend/src/pages/org/`, `backend/src/modules/org-reports/`

### Super Admin invoice problem fixed
- **What:** creating invoices from the Super Admin portal works again. Tests cover it.
- **Where:** `backend/src/modules/billing/`, `backend/test/billing.db.test.ts`

### Owner portal: layout and Overview
- **What:** new frame with a school and year choice that stays on every page, and an Overview that lists what needs attention first.
- **Where:** `frontend/src/components/portal/`, `frontend/src/components/layouts/OrgShell.tsx`, `frontend/src/pages/org/OrgHomePage.tsx`

---

## To do on the live database

1. **Roles.** Existing schools do not have the three new roles, and plain Staff keep their old wide access, until this is run in `backend/`:
   - `npx tsx prisma/apply-role-update.ts` shows what would change and writes nothing.
   - `npx tsx prisma/apply-role-update.ts --apply` makes the change. It leaves alone any Staff role a school has customised, and lists people who should move to a new role.
2. No migration is needed for anything above.
