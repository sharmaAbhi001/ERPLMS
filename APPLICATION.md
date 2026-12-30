# ERPLMS: the whole application

Written on 29 December 2026 from the code itself. Related files: `CHANGES.md` (what changed and why), `ACCESSIBILITY.md` (how easy it is to use, and what is left), `REMAINING_FEATURES.md` (what the PRD still asks for), `ERPLMS_Master_PRD_v2.md` (the plan).

## 1. What it is

A school management system that many school groups share. Each group (an **organization**) has its own schools, people and data, and cannot see any other group.

```
Super Admin (runs the platform)
  Organization (a school group, with an owner)
    School
      Academic year
        Class > Section > Student
```

There is no public sign-up. The Super Admin creates an owner, the owner adds schools and staff, and the school admits students. A parent login is made during admission.

**Technology:** React 19, Vite and Tailwind in `frontend/`. Express, Prisma 6 and PostgreSQL (Neon) in `backend/`. Redis is optional and only makes things faster. English and Hindi.

## 2. Portals and who uses them

Everyone signs in on the same page and lands in the portal for their role. A person cannot open another portal by typing its address.

| Portal | Address | Who | What they do there |
|---|---|---|---|
| Platform | `/super` | Super Admin | Organizations, owners, plans, billing, users, activity record |
| Owner | `/org` | Organization owner, admin and office staff | Compare schools and act on problems |
| School workspace | `/s/{school}/a/{year}` | School admin, coordinator, accountant, HR manager, receptionist | Daily school work; the menu shows only what the role allows |
| Staff | `/staff` | Teacher, librarian, other staff | Own classes or library desk, plus own leave, payslips and books |
| Parent | `/parent` | Parents | Each child's day, attendance, fees and online payment, results, homework, timetable, documents, books and notices |
| Student | `/student` | Students | Own day, attendance, homework, lessons, quizzes, results, fees, timetable, documents, books and notices |
| Public | `/login`, `/forgot-password`, `/o/{name}/login`, `/pay/{token}` | Anyone | Sign in, reset password, pay a plan invoice |

### Pages in the owner portal

| Page | Question it answers |
|---|---|
| Overview | Which school needs attention today? |
| Schools, one school, add a school | How is each school doing? |
| Fees, Attendance, Exams | Which school is behind, and by how much? |
| Staff | Who works where, and who can sign in? |
| Roles and permissions | What can each role do? |
| Plan and billing | What do we have, and what do we owe? |
| Activity record | Who changed what, and when? |

A school and a year chosen at the top stay chosen on every owner page.

## 3. Roles

| Role | Can do | Cannot do |
|---|---|---|
| Super Admin | Everything on the platform | |
| Organization owner | Everything in their schools, and roles and plan | See other organizations |
| Organization admin | Add and manage schools, staff and roles; all school work | |
| Organization staff | Read school records | Change anything |
| School admin | Everything in one school | See other schools |
| Academic coordinator | Classes, students, timetable, exams, notices, learning, import; read attendance | Fees, salaries, library, taking attendance |
| Teacher | Attendance and marks for their own sections; see those students and their fees; learning content | Other sections |
| Accountant | Take fees, refunds, concessions, reports and reminders | Marks, salaries |
| HR manager | Employees, leave, payroll | Students, fees |
| Receptionist | Admit students, parent contacts | Fees, marks, salaries |
| Librarian | Books, copies, issue and return | Everything else |
| Staff | Own leave, payslips, books, notices | All school records |
| Parent, Student | Own records only | Everyone else's records |

These are starting roles. An owner can change what a role may do for the whole organization or for one school.

## 4. How access is decided

Every request passes these checks on the server. Hiding a menu item is only for convenience.

1. **Signed in.** An access token lasts 15 minutes. A refresh cookie renews it and is replaced on every use.
2. **Plan.** The school's plan includes the module (`requireModule`).
3. **Permission.** The role holds the code, such as `school.fees.manage` (`requirePermission`).
4. **Right school.** The school belongs to the person's organization, and to their own school if they have one (`assertSchoolAccess`).
5. **Right rows.** Teachers get their own sections only (`resolveSectionScope`). Families get their own children only (`assertStudentReadable`).

A school role can hold only `school.*` codes, and no organization role can hold `platform.*` codes.

## 5. Modules and plans

| Plan | Modules |
|---|---|
| Basic | Students, Parents, Academics, Attendance, Fees, Import |
| Standard | Basic plus Teachers, Staff, Timetable, Exams, Notices, Parent and Student portals |
| Professional | Standard plus Learning and Analytics |
| Enterprise | Every module, including AI, Transport, Library, Hostel, HR and Payroll |

The Super Admin can switch one module on or off for one school.

## 6. What each module does

| Module | Built today | API |
|---|---|---|
| Academics | Years, terms, classes, sections, subjects | `/academics`, `/subjects` |
| Move to next year | Moves every class up in one go; undo until the year starts | `/year-move` |
| Calendar | Holidays, exams, meetings, events | `/calendar` |
| Students | Admission with parent login, directory, promotion, one-student page, documents | `/students`, `/documents` |
| Parents | Accounts, several children per parent | `/parents` |
| Teachers and staff | Teachers grouped by subject, class and subject assignment, staff directory | `/teachers`, `/staff` |
| Attendance | Daily register per section with lock; families are told about an absence; parents report absences and the school answers; saved on the device when the internet is down | `/attendance` |
| Timetable | Periods, builder, teacher clash check | `/timetable` |
| Fees | Class fee plans, monthly dues, part payments, receipts, refunds, concessions, late fees, discounts, online payment, reports, overdue reminders | `/fees`, `/payments` (Razorpay) |
| Exams | Exams, papers, marks entry, publishing, report cards, board results | `/exams` |
| Learning | Courses, lessons (text), assignments, quizzes, progress | `/lms` |
| Notices | School notices and the bell inbox | `/notices` |
| Import | Spreadsheet upload, column matching, checks, undo | `/imports` |
| Library | Titles, copies, issue, return, renew. No fines or reservations, on purpose | `/ops/library` |
| HR | Employees, leave requests and decisions | `/ops/hr` |
| Payroll | Salary structure, monthly run, PF, payslips. No other statutory deductions, on purpose | `/ops/payroll` |
| Transport, Hostel | Simple registers and allocation | `/ops/transport`, `/ops/hostel` |
| Analytics | School charts | `/dashboard/analytics` |
| AI | One basic question box; not being extended now | `/ai` |
| Self-service | My timetable, leave, payslips, books | `/me` |
| Owner reports | All owner pages | `/org-reports` |
| Platform | Organizations, plans, billing, module switches | `/organizations`, `/plans`, `/billing`, `/entitlements` |

## 7. Automatic messages (in the app)

| When | Who is told | Opens |
|---|---|---|
| A child is marked absent (last 3 days only), or that mark is corrected | Student and parents | Home |
| A fee payment is taken | Student and parents | Fees |
| The accountant sends overdue reminders (at most once in 7 days) | Student and parents | Fees |
| Results or a board result are published | Student and parents | Results |
| Someone asks for leave | People who manage HR in that school | HR, leave list |
| Leave is approved or rejected | The person who asked | My leave |
| A notice is published | Everyone in the school | Notices |

No SMS, WhatsApp or email is sent for these. Email is used only for password reset codes.

## 8. Where things are in the code

| Looking for | Place |
|---|---|
| Colours for every page | `frontend/src/styles/theme.css` |
| Page frame: owner portal / all others | `components/portal/portal-shell.tsx` / `components/app-shell.tsx` |
| Cards, status labels, report pages | `components/portal/portal-kit.tsx`, `report-kit.tsx` |
| Page addresses | `frontend/src/App.tsx` |
| Who sees which menu and portal | `frontend/src/lib/access.ts`, `modules.ts`, and the `*Layout.tsx` files |
| API addresses | `backend/src/routes`, then `backend/src/modules/{name}` |
| Starting roles | `backend/prisma/role-templates.ts` |
| Plans and modules | `backend/src/common/entitlements.ts` |
| Messages, activity record, events | `backend/src/common/notify.ts`, `audit.ts` and `activity.ts`, `events.ts` |
| Tables (106) | `backend/prisma/schema.prisma` |

## 9. Running and testing

```
backend:   npm install, copy .env.example to .env, npx prisma generate, npm run dev
frontend:  npm install, npm run dev
tests:     npm test in each folder
```

The backend tests that need data run only when `TEST_DATABASE_URL` points to a **local** PostgreSQL filled by `prisma/seed-org-test.ts`; otherwise they are skipped. `prisma/seed-demo.ts` fills a full demo school. Never point either one at the live database.

**On a server:** `deploy/README.md`. The same setup is used for the shared cloud version and for a school with its own server.

## 10. Build phases

| Phase | Content | State |
|---|---|---|
| 1. Access and safety | Portals, roles, permission limits, devices, activity record | Mostly done. Left: two-step sign-in, security events, approval for refunds |
| 2. Complete the ERP | Messages, reminders, owner reports, calendar, documents, late fees, discounts, online payment, move to next year | Mostly done. Left: transfer between schools, question bank and online exams, SMS and WhatsApp (provider not chosen yet) |
| 3. Learning | Videos and files, time tracking, live classes | Basics only |
| 4. Apps | Mobile apps, parent and teacher chat | Web portals only |
| 5. Insight | Teacher page, trends, approval workflows | Owner comparison done |
| 6. AI | | On hold, by decision |
| 7. Operations | Transport, hostel, HR depth | Library, HR and payroll done; transport low priority |

Nearly everything left in phases 2 to 5 needs new database tables.

## 11. Known problems

- `prisma migrate deploy` alone cannot build an **empty** database. Use `npx tsx prisma/prepare-db.ts` in `backend/`; the server setup does this by itself.
- `SUPER_ADMIN_PASSWORD` falls back to a known default on a developer's PC. In production the API refuses to start with it.
- There are two kinds of Razorpay account: the platform's own for subscriptions (Super Admin, Billing) and one per school for fees (owner, school page).
- Razorpay has been tested only with a stand-in. Try it with test keys before taking real money. Refunds in the app do not send money back through Razorpay.
- Uploaded files are on the server's own disk (`UPLOAD_DIR`), so they need their own backup. The setup in `deploy/` includes them in its daily backup, when that is switched on.
- Hindi covers sign in and the parent and student portals. About 40 staff, owner and Super Admin screens are English only (`ACCESSIBILITY.md`).
- Without internet, attendance and fees can be saved only if the page is already open; the app cannot be opened from nothing.
- A student can take a quiz as often as they like; there is no limit to set.
- A signed-out device can keep working until its 15-minute token ends.
