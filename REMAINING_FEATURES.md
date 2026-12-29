# ERPLMS — Features Remaining (from the Master PRD v2)

**Based on:** a scan of the code on 27 December 2026, compared against `ERPLMS_Master_PRD_v2.md`. Updated on 29 December 2026: ticked items are built (details in `CHANGES.md`).
**Companion file:** `BUILT_FEATURES.md` lists what already exists.

Each item gives the PRD section and what is missing. **Partial** means part of it exists; the note says which part is still to do.

---

## Phase 1: Hardening, entitlements and security

### Entitlements (PRD §9–15, §35–36)
- [ ] **Feature-level entitlements inside a module** (for example LMS → `live_classes`, Fees → `scholarships`). Only whole modules are switched on or off today. The `Feature` / `PlanFeature` tables exist but nothing enforces them.
- [ ] **Add-ons** (PRD §12): buy LMS / AI / Transport on top of a base plan. There is no `AddOn` model or purchase flow.
- [ ] **Feature overrides per school** (`FeatureOverrides`). Only module overrides exist.
- [ ] **Organization-controlled module availability per school "where permitted"** (PRD §6). Overrides are Super Admin only.
- [ ] **Usage limits per plan.** The AI request limit is hard-coded to 5,000 instead of coming from the plan. There are no storage or user limits.
- [x] **Module check for ANALYTICS** on the API.
- [ ] **Module checks for PARENT_PORTAL and STUDENT_PORTAL on the API.** The portals lock their home page by plan, but the API does not refuse the calls.
- [ ] **Upgrade prompt for locked modules** (PRD §15), if commercially wanted.

### Security (PRD §38)
- [ ] **MFA for privileged users** (Super Admin, Org Owner, School Admin).
- [ ] **Suspicious-login detection** (new device, new location, unusual time).
- [ ] **Security event log** (failed logins, lockouts, token reuse, role changes) with a viewer.
- [ ] **Approval for sensitive financial actions** (refunds, concessions, invoice voids).
- [x] **Session / device management screen** (account menu, "Signed-in devices"). It shows times only; device names need a new column.
- [ ] **Require a strong Super Admin password in production.** The config falls back to `SuperAdmin@123`.
- [x] **Limit permission codes by role level.** School roles take only `school.*` codes; no organization role takes `platform.*`.

### Audit (PRD §39 Phase 1)
- [ ] Log every Super Admin action (plan changes, invoice voids, suspensions, overrides).
- [x] Log payments, refunds, concessions, paid invoices and leave decisions.
- [ ] Log mark changes and promotions.
- [x] Audit viewer with filters and paging, for the Super Admin and for owners (`/org/activity`).

---

## Phase 2: Complete the ERP

### Students (PRD §16.1)
- [ ] **Student transfer** between schools, and transfer certificates.
- [x] **Student documents: upload and manage**, and open them in the parent and student portals.
- [ ] **Full student history** across years.

### Teachers (PRD §16.3)
- [ ] Teacher workload.
- [ ] Teacher performance.
- [ ] Teacher leave (HR leave exists, but it isn't linked to teachers or the timetable).

### Academics (PRD §16.4)
- [ ] **Curriculum** (syllabus and topics per subject and class).
- [x] **Academic calendar** (holidays, events, exam dates).

### Attendance (PRD §16.5)
- [ ] **Subject-wise / period-wise attendance.** Only daily attendance per section exists.
- [ ] **Attendance trends.** The `AttendanceSummary` table exists but isn't filled.
- [x] **Absence alerts** to parents, in the app. SMS and WhatsApp still need a provider.

### Fees (PRD §17)
- [x] **Scholarships** (as a discount)
- [x] **Sibling discounts**
- [x] **Custom discount rules**
- [x] **Late fees** (automatic penalty after the due date)
- [ ] **Payment links for school fees** (links exist only for SaaS billing)
- [x] **Razorpay** for fees and for SaaS billing. Still to do: a trial with real test keys, and refunds through Razorpay.
- [x] **Fee reminders** in the app, sent by the accountant with one button. Sending them on a schedule is still to do.
- [ ] **Collection analytics and financial forecasting**
- [x] **Screens for concessions and refunds** (on the fee payment page)

### Examination (PRD §18)
- [ ] **Question bank: MCQ and descriptive questions.** The tables exist, but there is no API.
- [ ] **Online exam taking and student submissions.** The tables exist, but there is no API or screen.
- [ ] **Automatic grading for MCQ** and grade bands (for example A1, A2, B1).
- [ ] **Exam performance analytics** (class, subject, student trends).

### Communication (PRD §23)
- [ ] **Notification engine:** domain event → template → channel → delivery.
- [ ] **Channels:** push, SMS, WhatsApp, and email for school notices. Today there is in-app only, plus email for password reset.
- [ ] **Message templates.**
- [x] **Event-triggered notifications:** payment received, overdue fee, absence, exam result, leave request and decision.
- [ ] **Event-triggered notifications still missing:** assignment due, homework, emergency, admission.

### Subscription UI and billing (PRD §39 Phase 2)
- [ ] Self-service upgrade / checkout for organizations.
- [ ] Recurring billing, renewals, expiry handling and grace periods.
- [ ] Invoice PDFs and tax (GST) details.

---

## Phase 3: LMS (PRD §19–20)

LMS basics exist (courses, modules, lessons, assignments, quizzes, progress). Still to do:
- [ ] **Lesson resource types:** video, PDF, article, attachments (`LessonResource`). Lessons hold text content only today.
- [ ] **Video progress tracking** (started, progress %, completed, replayed).
- [ ] **Time spent tracking.**
- [ ] **Learning activity log** (`LearningActivity`): course opened, lesson started / completed, assignment started.
- [ ] **Student learning profile** built from that activity.
- [ ] **Live classes.**
- [ ] **Learning analytics** for teachers and principals.

---

## Phase 4: Apps (PRD §24–25)

Web portals for students and parents exist. Still to do:
- [ ] **Native / mobile parent app** (independently licensable).
- [ ] **Native / mobile student app.**
- [x] **Online fee payment by parents.** The school must connect Razorpay first.
- [ ] **Parent ↔ teacher messaging.**
- [ ] **Push notifications.**
- [x] **LMS progress and assignments in the parent view.**
- [x] **Report an absence or ask for leave from the parent portal.**
- [ ] **Open the app without internet** (today a page that is already open keeps working for attendance and fees).
- [ ] **Hindi for the staff, owner and Super Admin portals** (see `ACCESSIBILITY.md`).
- [ ] **AI parent assistant and AI learning assistant inside the apps.**
- [ ] **Dedicated teacher experience** (a teacher home: my classes, my timetable, pending marking).

---

## Phase 5: Intelligence (PRD §21–22, §26–28, §32)

### Event platform (§27)
- [ ] Emit domain events from **every** module. Emitted today: admission, imports, notices, attendance, results, payments, fee reminders, leave. Missing: StudentPromoted, AssignmentSubmitted, QuizCompleted, FeeDueCreated, TeacherAssigned, CourseCompleted, ParentMessageSent.

### Student 360 (§21)
- [ ] Add **LMS, assignments, behaviour, communication and AI insights** sections. It currently shows attendance, fees, exams, board results, documents and timeline.
- [ ] **Behaviour / discipline records** (no model yet).

### Teacher 360 (§22)
- [ ] The whole Teacher 360 page: profile, subjects, classes, timetable, attendance, assignments, exams, LMS, student outcomes, workload, leave, communication, AI insights.

### Analytics (§28)
- [ ] **Drill-down:** organization → school → class → section → student.
- [x] **Organization analytics:** schools compared on fees, attendance, exams and staff.
- [ ] **Organization analytics still missing:** academic trends, LMS adoption, teacher workload.
- [ ] **School analytics:** academic performance, teacher workload, LMS engagement (today: counts, fee dues, attendance).

### Organization intelligence (§32)
- [x] Flag schools needing attention on fees, attendance and missing marks (owner Overview).
- [ ] Flag improving schools, workload and LMS risks.

### Workflow engine (§26)
- [ ] Configurable trigger → conditions → approval → action → notification.
- [ ] Workflows: admission, student transfer, fee concession, fee refund, teacher leave, student leave, document approval, parent request, discipline.

---

## Phase 6: AI (PRD §29–31)

A basic `POST /ai/ask` exists: four agent names and a small school summary sent to OpenAI `gpt-4o-mini`. Still to do:
- [ ] **AI gateway** with authorization and audit of every prompt and answer.
- [ ] **Context builder** per role, limited to the data that user may see (a teacher sees only their classes, a parent only their children).
- [ ] **Tool registry** so the AI can look up data through permission-checked tools.
- [ ] **Student AI:** learning assistant, weak-topic analysis, study plans, recommendations.
- [ ] **Teacher AI:** lesson plans, quiz / assignment / question generation, student and class analysis, grading help.
- [ ] **Parent AI:** child performance, attendance, fees, timetable, assignments.
- [ ] **Principal AI:** interventions and deeper school analysis.
- [ ] **Organization AI:** cross-school comparison, executive summaries.
- [ ] **Metering per plan:** requests, tokens, model, tool calls and cost estimate per organization, school and user. Today it logs requests and an approximate prompt token count only.
- [ ] **Choice of model provider** in config (currently fixed to OpenAI).

---

## Phase 7: Enterprise operations (PRD §33)

Basics exist for all five modules. Still to do:

| Module | Missing |
|---|---|
| Transport | Drivers, stops, GPS tracking, transport fees linked to the fee ledger |
| Library | Nothing planned. Copies are built; fines and reservations were left out on purpose |
| Hostel | Beds, hostel attendance, hostel fees linked to the fee ledger |
| HR | Staff attendance, employee documents, departments |
| Payroll | Nothing planned beyond PF. Salary structures, PF and payslips are built |

---

## Future (PRD §4)
- [ ] **Campus level** under School (Organization → School → Campus).

---

## Suggested order

1. **Security and entitlement gaps** (Phase 1). These are small, and the rest builds on them.
2. **Communication engine + domain events everywhere.** Notifications, analytics, Student 360 and AI all depend on events.
3. **Exams: questions and online exams**, which sell to schools now. The fee extras are done.
4. **LMS resources and tracking**, then **analytics drill-down** and **Teacher 360**.
5. **AI gateway with tools and role-limited context**, then the role assistants.
6. **Mobile apps** and the remaining **operations** depth.
