# Changes

What was changed, for which feature. Newest first. Everything is on the `main` branch.

**Database:** the newest group of changes needs 9 new tables. No existing table is altered. They were added to the live database on 29 December 2026. What is left to do is at the end.

---

## 30 December 2026: ready to run on a server

**Database:** no change to any table.

### One setup for the shared cloud and for a school's own server
- **What:** the whole app starts on one server with Docker: 4 containers: website with automatic HTTPS, API, PostgreSQL 18 and Redis. A daily backup is a fifth one, off until it is switched on. Only the website can be reached from outside. The steps are in `deploy/README.md`.
- **Backups:** one a day, 7 kept, with commands to check one and to go back to one. Going back keeps the present data too. A copy to S3 can be turned on.
- **Where:** `deploy/`, `backend/Dockerfile`, `frontend/Dockerfile`

### Automatic tests and releases
- **What:** GitHub tests every push. A push to `main` is also built, stored in ECR and started on the server through SSM, once this is switched on. A version that does not become healthy is replaced by the one before it. No AWS keys are saved in GitHub. For now it is switched off and runs only by hand.
- **Where:** `.github/workflows/release.yml`, `deploy/aws-setup.yml`, `deploy/release.sh`, `deploy/send-release.sh`, `deploy/server-setup.sh`

### A new, empty database can be built
- **What:** the migrations could not build an empty database: two start with a hidden character, and many tables were once added without a migration. An empty database now gets the whole structure in one step, and later migrations run as usual. A database already in use is only given its new migrations.
- **Where:** `backend/prisma/prepare-db.ts`, `backend/prisma/start/schema.sql`

### The server refuses known passwords
- **What:** with `NODE_ENV=production` the API does not start with the default Super Admin password or the example secrets.
- **Where:** `backend/src/config/index.ts`

### Smaller
- Redis on a developer's PC is no longer open to the network (`docker-compose.yml`).
- Backend tests run one file at a time, because two of them could disturb each other.

## 29 December 2026, fourth part: absence reports, weak internet, fair limits

**Database:** 2 new tables, `AbsenceReport` and `IdempotencyKey` (migration `20261229200000_absence_and_safe_resend`). No existing table is altered. Added to the live database on 30 December 2026.

### Parents tell the school about an absence
- **What:** a parent sends the days and the reason. The class teacher (or the office, if there is none) gets a message and allows it or says why not. Allowed days are already set to Leave when attendance is taken, and days already marked Absent become Leave, except in a locked register.
- **Rules:** only a parent, only for their own child, at most 30 days, up to 7 days afterwards. A parent can take it back until it is answered.
- **Where:** `backend/src/modules/attendance/absence.ts`, `frontend/src/components/portal/family-absence.tsx`, `frontend/src/pages/session/AbsenceRequestsPage.tsx`, `backend/test/absence.db.test.ts`

### Attendance and fees are not lost when the internet is
- **What:** each save is written on the device first, then sent. It is tried 3 times. If that fails it stays on the device, a bar says so on every page, and it is sent when the internet is back. A payment then shows its receipt number, booked with the time the money was taken.
- **Never twice:** every save has its own key (`Idempotency-Key`), stored in the same database transaction as the save. Sent again, it returns the first result.
- **Never over someone else's work:** an old register from a device does not replace one another person saved later. The teacher chooses which to keep.
- **Limits:** the page must already be open. A browser cannot load the app from nothing without internet. Online payments always need internet.
- **Where:** `backend/src/common/idempotency.ts`, `frontend/src/lib/outbox.ts`, `frontend/src/components/unsent.tsx`, `frontend/src/lib/api.ts` (`postCritical`), `backend/test/safe-resend.db.test.ts`, `frontend/src/lib/outbox.test.ts`

### A weak connection no longer signs anyone out
- **What:** only a clear "this sign-in is over" from the server signs a person out. If the server is busy or cannot be reached, the app says so and keeps trying.
- **Where:** `frontend/src/lib/api.ts`, `frontend/src/lib/auth.tsx`, `frontend/src/components/cant-reach.tsx`

### Limits for each sign-in, not for each internet address
- **What:** a token bucket for each session: 120 calls at once, then 4 a second. Asking to stay signed in: 30 at once, then 1 every 5 seconds. Only calls without a sign-in are counted by address. It replaces the limit of 3,000 below. Shared between servers when Redis is on.
- **Where:** `backend/src/common/token-bucket.ts`, `backend/test/token-bucket.test.ts`

### Known fault, not from this change
- Two old migrations (`20260811000000_multi_tenant_phase1`, `20260811010000_production_rbac`) start with a hidden character, so `prisma migrate deploy` stops on an empty database. Databases that already have them are fine.

---

## 29 December 2026, third part: family portals and accessibility

No database change.

### Parent and student portals
- **What:** a new home page answers "what is happening today, what needs attention, what comes next". New pages: Attendance (month view and each day missed) and Learning (lessons, homework and quizzes). The student hands in work; the parent sees it but cannot do it for them. A parent with several children picks one, and the choice stays from page to page.
- **Language:** every page of both portals, sign in and forgot password are in Hindi and English.
- **Safety:** a family sees only its own child. Quiz answers and teachers' private notes are never sent. Marked homework cannot be changed. A notice for one class goes only to that class; before, every family saw it.
- **Where:** `frontend/src/pages/family/`, `frontend/src/components/portal/child.tsx`, `backend/src/modules/portal/family.ts`, `backend/src/modules/lms/lms.routes.ts`, `backend/src/modules/me/me.routes.ts`, `backend/test/family.db.test.ts`

### Easier to use for everyone
- **What:** readable colours, names on all fields and buttons, keyboard use, page names read aloud. The measured result and what is left are in `ACCESSIBILITY.md`.
- **Where:** `frontend/src/components/route-a11y.tsx`, `form-field.tsx`, `ui/date-picker.tsx`, `frontend/src/lib/words.ts`, `frontend/src/locales/hi-words.json`

### People at one school no longer signed out together
- **What:** one internet address could reload pages only 30 times in 15 minutes, and a school shares one address. The limit is now 3,000. Wrong passwords keep their own strict limit.
- **Where:** `backend/src/common/rateLimit.ts`

### Class names
- **What:** "Class 10 10A" is now "Class 10A" in the portals, library and fee reminders.

---

## 29 December 2026, second part

### Two separate Razorpay accounts
- **What:** subscription money goes to the platform's own account, connected by the Super Admin on the Billing page. School fees go to each school's own account, connected by the owner on the school page. The two never mix.
- **Safety:** the practice payment page, which marks an invoice paid without money, stops working once Razorpay is connected, and never runs in production.
- **Where:** `backend/src/modules/billing/platform-account.ts`, `frontend/src/pages/super/SubscriptionPayments.tsx`, `frontend/src/components/razorpay-key-dialog.tsx`
- **Database:** one new table, `PlatformPaymentAccount`.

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

1. **Roles: done on 29 December 2026.** The three new roles were added, and plain Staff lost access to student, class, attendance and fee records. Still to do by hand: give the receptionist and the librarian their new roles on the Staff page. To check again, run `npx tsx prisma/apply-role-update.ts` in `backend/`; without `--apply` it writes nothing.
2. **New tables: done on 29 December 2026.** The migration `20261229180000_calendar_discounts_online_fees` is applied.
3. **Razorpay.** Set `PAYMENT_KEYS_SECRET` on the server (a long random text; keep it, because saved keys cannot be read without it). Then the owner connects the school on its page and adds the webhook address shown there in Razorpay, for the event `payment.captured`.
4. **Subscription payments.** The table was added on 29 December 2026. The Super Admin connects Razorpay on the Billing page and adds the webhook address shown there, for the event `payment_link.paid`. The `RAZORPAY_*` server settings still work, but the key saved on the page is used first.
5. **Uploaded files** are kept in the server folder set by `UPLOAD_DIR`. Use a folder that is backed up and is not wiped on each release.
