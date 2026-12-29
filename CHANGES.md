# Changes

What was changed, for which feature. Newest first. Everything is on the `main` branch.

**Database:** the newest group of changes needs 9 new tables. No existing table is altered. They exist only on local test databases until the update is run on the live one. See "To do on the live database" at the end.

---

## 29 December 2026, second part

### Move to next year
- **What:** Students > Move to next year. The next class for every section is filled in already. Mark who stays back, press Prepare, then Start. Prepare can be undone until the year starts. Teacher assignments, class teachers and fee plans are copied. The last class finishes school. Parents still see fees left from the year before.
- **Where:** `backend/src/modules/year-move/`, `frontend/src/pages/session/YearMovePage.tsx`

### Teachers by subject
- **What:** the Teachers page groups teachers under each subject. A teacher belongs to one school and can have several subjects, chosen when adding them or later. Assigning a class also adds the subject.
- **Where:** `backend/src/modules/teachers/`, `frontend/src/pages/session/TeachersPage.tsx`

### School calendar
- **What:** holidays, exams, meetings and events, in every portal. Exam dates appear by themselves. The attendance page says when the day is a holiday.
- **Where:** `backend/src/modules/calendar/`, `frontend/src/pages/shared/SchoolCalendarPage.tsx`

### Student documents
- **What:** the school uploads files on the student's page. The student and parents can open them and nobody else outside the school can.
- **Where:** `backend/src/modules/documents/`, `frontend/src/pages/shared/StudentDocuments.tsx`

### Late fees and discounts
- **What:** Late fees and discounts page. A late fee is added by itself after the days the school allows, up to a limit, and can be removed for one student with a reason. Discounts can be for brothers and sisters, scholarships or any group, and come off the fees by themselves.
- **Where:** `backend/src/modules/fees/late-fees.ts`, `discounts.ts`, `frontend/src/pages/session/FeeRulesPage.tsx`

### Online payment with Razorpay
- **What:** parents can pay fees online and get a receipt. The owner connects each school's own Razorpay account on the school page. The secret is stored encrypted. Plan invoices can also be paid through Razorpay. Tested with a stand-in for Razorpay, not with the real service.
- **Where:** `backend/src/infrastructure/razorpay/`, `backend/src/modules/fees/online-fees.ts`, `backend/src/modules/payments/`, `frontend/src/pages/session/PayOnline.tsx`, `frontend/src/pages/org/OnlinePayments.tsx`
- **Limit:** a refund recorded in the app does not send money back. Do that in Razorpay as well.

### Fixes found on the way
- Concessions were missing from the dues shown on the payment page. They are now taken off.
- Promoted and graduated students with unpaid fees now stay in the payment list and reminders.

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
2. **New tables.** The second part of 29 December needs `backend/prisma/migrations/20261229180000_calendar_discounts_online_fees`. It creates 9 tables and fills one of them (teacher subjects) from the current class assignments. Run `npx prisma migrate deploy` in `backend/`. Until then the new pages say "This is not ready yet", and the older pages keep working.
3. **Razorpay.** Set `PAYMENT_KEYS_SECRET` on the server (a long random text; keep it, because saved keys cannot be read without it). Then the owner connects the school on its page and adds the webhook address shown there in Razorpay, for the event `payment.captured`.
4. **Plan invoices through Razorpay** (optional). Set `BILLING_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET`, and add the webhook `/api/payments/razorpay/plans` for the event `payment_link.paid`.
5. **Uploaded files** are kept in the server folder set by `UPLOAD_DIR`. Use a folder that is backed up and is not wiped on each release.
