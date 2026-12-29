# ERPLMS — Master Product Requirements Document (PRD)
## AI-Powered, Modular, Multi-Tenant School Operating System

**Version:** 2.0  
**Status:** Product Master PRD  
**Date:** 16 August 2026

---

# 1. Product Vision

ERPLMS is a **multi-tenant, modular School Operating System** for organizations that operate one or more schools.

The product combines:

- School ERP
- Student Information System
- Fee & Finance Management
- Academic Management
- Teacher Management
- Attendance
- Examination
- Learning Management System (LMS)
- Parent & Student Apps
- Communication
- Workflow Automation
- Analytics
- AI-powered intelligence
- Organization-level management
- SaaS subscriptions and module-based entitlements

The core product principle is:

> **Every school should be able to buy only what it needs, while high-end school groups can activate the complete platform.**

Therefore, ERPLMS must support schools ranging from:

**Basic School → Growing School → Advanced School → Enterprise School Group**

without requiring separate products or separate codebases.

---

# 2. Product Positioning

ERPLMS should not be positioned merely as:

> "School Management Software"

The intended positioning is:

> **An AI-powered, modular School Operating System for modern education organizations.**

The differentiation comes from connecting:

```text
ERP
 +
LMS
 +
Student Data
 +
Teacher Data
 +
Financial Data
 +
Operational Events
 +
Analytics
 +
AI
 =
School Intelligence
```

---

# 3. Product Strategy: Modular SaaS

The platform must be **module-driven**.

A school may purchase only:

```text
Students
+
Fees
```

Another school may purchase:

```text
Students
+
Fees
+
Teachers
+
Attendance
+
Exams
```

A high-end school may purchase:

```text
Full ERP
+
LMS
+
Parent App
+
Student App
+
AI
+
Analytics
+
Transport
+
Library
+
HR
+
Payroll
```

The same platform and architecture must support all of these configurations.

---

# 4. Multi-Tenant Hierarchy

Primary hierarchy:

```text
PLATFORM
   │
   └── ORGANIZATION
          │
          ├── SCHOOL A
          │      │
          │      └── ACADEMIC YEAR
          │             ├── Classes
          │             ├── Sections
          │             └── Students
          │
          ├── SCHOOL B
          │
          └── SCHOOL C
```

Where required in future:

```text
Organization
   ↓
School
   ↓
Campus
```

The existing product already uses:

```text
Organization
   ↓
School
   ↓
Academic Year / Session
   ↓
Classes
   ↓
Sections
   ↓
Student Enrollment
```

This hierarchy remains the core of the product.

---

# 5. Core User Levels

## 5.1 Platform Level

### Super Admin

The platform operator controls:

- Organizations
- Organization owners
- Schools
- Global module catalog
- Plans
- Features
- Module pricing
- Module entitlements
- Organization subscriptions
- School subscriptions
- Feature activation/deactivation
- Platform-level configuration
- Platform users
- Security
- Audit
- Platform analytics
- AI usage
- Storage/usage limits

Most importantly:

> **Super Admin controls which modules/features are available to each customer.**

---

# 6. Organization Level

Organization represents a school group, trust, education company, or multi-school operator.

Organization-level users can manage:

- Multiple schools
- Organization staff
- Organization roles
- School configuration
- School-level module availability where permitted
- Organization analytics
- Cross-school reports
- Branding
- Policies
- Workflows

Example:

```text
ABC Education Group
│
├── ABC Public School
├── ABC International School
├── ABC Junior School
└── ABC Senior School
```

Organization-level dashboards must aggregate data across authorized schools.

---

# 7. School Level

School administrators operate an individual school.

Depending on the purchased modules, the school may have access to:

- Students
- Parents
- Teachers
- Staff
- Academics
- Attendance
- Fees
- Exams
- LMS
- Communication
- Transport
- Library
- Hostel
- HR
- Payroll
- Analytics
- AI
- Other future modules

---

# 8. Modular Product Architecture

The platform must separate:

## Platform capabilities

What the software technically supports.

## Plan entitlements

What a customer is allowed to use.

## User permissions

What a specific user is allowed to do.

Therefore:

```text
Platform supports Feature
          ↓
Subscription activates Module
          ↓
Module enables Feature
          ↓
RBAC controls User
          ↓
Scope controls Data
```

Example:

```text
LMS
 ↓
Course Management
 ↓
Teacher Role
 ↓
course.create permission
 ↓
School scope
```

A user must never gain access merely because a module exists.

---

# 9. Module vs Feature

A **Module** is a major product domain.

Examples:

```text
STUDENT_MANAGEMENT
FEE_MANAGEMENT
LMS
PARENT_APP
EXAMINATION
ATTENDANCE
TRANSPORT
LIBRARY
HR
PAYROLL
AI
ANALYTICS
```

A **Feature** is a capability inside a module.

Example:

```text
LMS
├── courses
├── lessons
├── videos
├── assignments
├── quizzes
├── live_classes
└── learning_analytics
```

Another example:

```text
FEE_MANAGEMENT
├── fee_structures
├── fee_dues
├── payment_collection
├── receipts
├── concessions
├── scholarships
├── refunds
└── fee_analytics
```

---

# 10. Entitlement Architecture

The platform should use a centralized entitlement engine.

Conceptually:

```text
Organization
    │
    └── Subscription
           │
           ├── Plan
           │
           └── Add-ons
                 │
                 ↓
             Entitlements
                 │
                 ↓
              Modules
                 │
                 ↓
              Features
```

Example:

```text
School A
Subscription = BASIC

Enabled:
✓ Students
✓ Fees
✓ Basic Attendance

Disabled:
✗ LMS
✗ Parent App
✗ AI
✗ Advanced Analytics
✗ Transport
```

School B:

```text
Subscription = STANDARD

Enabled:
✓ Students
✓ Fees
✓ Teachers
✓ Attendance
✓ Exams
✓ Parent App

Disabled:
✗ LMS
✗ AI
✗ Advanced Analytics
```

School C:

```text
Subscription = ENTERPRISE

Enabled:
✓ Everything
✓ LMS
✓ Parent App
✓ Student App
✓ AI
✓ Analytics
✓ Transport
✓ Library
✓ HR
✓ Payroll
```

---

# 11. Recommended Product Tiers

The exact commercial pricing can be decided later. The architecture should support tiers such as:

## BASIC

For small/basic schools.

Suggested modules:

- Student Management
- Parent/Guardian records
- Basic Fees
- Basic Attendance
- Basic Academics

---

## STANDARD

For growing schools.

Includes BASIC plus:

- Teacher Management
- Timetable
- Examination
- Advanced Fees
- Communication
- Parent Portal/App
- Student Portal

---

## PROFESSIONAL

For advanced schools.

Includes STANDARD plus:

- LMS
- Assignments
- Quizzes
- Learning Analytics
- Advanced Attendance
- Advanced Examination
- Advanced Analytics
- Workflow Automation
- Notifications

---

## ENTERPRISE

For high-end schools and school groups.

Includes:

- All ERP modules
- LMS
- Parent App
- Student App
- AI
- Organization Intelligence
- Advanced Analytics
- Transport
- Library
- Hostel
- HR
- Payroll
- Custom workflows
- Advanced security
- Organization-wide management
- Enterprise reporting

---

# 12. Add-On Architecture

Plans should not be the only mechanism.

Support add-ons.

Example:

```text
STANDARD
+
LMS Add-on
+
AI Add-on
+
Transport Add-on
```

This allows customers to customize their subscription.

The same school could therefore have:

```text
Base Plan
+
LMS
+
AI
```

without purchasing every enterprise module.

---

# 13. Module Activation Rules

A module can be active at different levels.

Recommended model:

```text
PLATFORM
   ↓
ORGANIZATION
   ↓
SCHOOL
```

Example:

```text
Platform:
LMS = AVAILABLE

Organization:
LMS = SUBSCRIBED

School A:
LMS = ENABLED

School B:
LMS = DISABLED
```

This is useful for organizations that have different school requirements.

Example:

```text
ABC Education Group

School A → ERP only
School B → ERP + LMS
School C → ERP + LMS + AI
School D → Enterprise
```

---

# 14. Feature Resolution

Feature availability should be calculated centrally.

Conceptual flow:

```text
Request
 ↓
Authenticated User
 ↓
Tenant Context
 ↓
Subscription Check
 ↓
Module Check
 ↓
Feature Check
 ↓
Permission Check
 ↓
Scope Check
 ↓
Controller / Service
```

A user should pass all applicable layers.

Example:

```text
Teacher requests:
POST /courses

1. Is school active?
2. Is LMS subscribed?
3. Is course-management feature enabled?
4. Does teacher have course.create?
5. Does teacher have access to this school/class?
6. Execute
```

---

# 15. Frontend Module Gating

The frontend must not merely hide modules.

It should know entitlement state.

Example:

```text
Dashboard
Students
Fees
Teachers
Attendance
Exams
----------------
LMS 🔒
AI 🔒
Analytics 🔒
Transport 🔒
```

For disabled modules:

- Hide completely, OR
- Show an upgrade prompt if commercially desirable.

However, backend enforcement is mandatory.

Frontend visibility is only UX.

---

# 16. Core ERP Modules

## 16.1 Student Information System

Capabilities:

- Student profile
- Admission
- Enrollment
- Promotion
- Transfer
- Student documents
- Parent/guardian relationships
- Student status
- Roll numbers
- Student history
- Student timeline

---

## 16.2 Parent Management

- Parent accounts
- Multiple children
- Guardian relationships
- Primary guardian
- Parent communication
- Parent dashboard
- Parent app

---

## 16.3 Teacher Management

- Teacher profiles
- Teacher accounts
- Subject assignment
- Class assignment
- Class teacher
- Workload
- Timetable
- Attendance responsibilities
- LMS responsibilities
- Teacher performance

---

## 16.4 Academic Management

- Academic years
- Terms
- Classes
- Sections
- Subjects
- Curriculum
- Academic calendar

---

## 16.5 Attendance

- Daily attendance
- Subject attendance
- Present
- Absent
- Leave
- Tardy
- Early departure
- Excused
- Attendance trends
- Alerts

---

# 17. Advanced Fee Management

The current fee architecture should remain the foundation.

Current capabilities include:

- Class fee structures
- Monthly/quarterly/annual fees
- Fee dues
- Payment allocation
- Payment waterfall
- Receipts
- Exam payments
- Student fee view

Extend with:

- Scholarships
- Concessions
- Sibling discounts
- Custom discounts
- Refunds
- Partial payments
- Advance payments
- Late fees
- Payment links
- UPI
- Payment gateways
- Automated reminders
- Aging reports
- Collection analytics
- Financial forecasting

---

# 18. Examination

Complete the existing examination capabilities.

Include:

- Exam creation
- Papers
- Questions
- MCQ
- Descriptive questions
- Online exams
- Offline exams
- Submissions
- Grading
- Marks
- Grades
- Results
- Report cards
- Result publishing
- Performance analytics

---

# 19. LMS Module

The LMS is a premium differentiating module.

Core hierarchy:

```text
Course
 ↓
Module
 ↓
Lesson
 ├── Video
 ├── PDF
 ├── Article
 ├── Quiz
 └── Assignment
```

Entities:

```text
Course
CourseModule
Lesson
LessonResource
CourseEnrollment
LessonProgress
VideoProgress
Quiz
QuizAttempt
Assignment
AssignmentSubmission
LearningActivity
```

---

# 20. LMS Tracking

Track:

- Course opened
- Lesson started
- Lesson completed
- Video started
- Video progress
- Video completed
- Video replayed
- Time spent
- Quiz attempt
- Quiz score
- Assignment started
- Assignment submitted
- Assignment graded

This creates a Student Learning Profile.

---

# 21. Student 360

Every student should have a unified profile:

```text
Student
│
├── Personal
├── Academic
├── Attendance
├── Fees
├── Exams
├── LMS
├── Assignments
├── Behaviour
├── Communication
├── Documents
├── Parents
├── Timeline
└── AI Insights
```

The goal is:

> One student → one complete educational history.

---

# 22. Teacher 360

```text
Teacher
│
├── Profile
├── Subjects
├── Classes
├── Timetable
├── Attendance
├── Assignments
├── Exams
├── LMS
├── Student Outcomes
├── Workload
├── Leave
├── Communication
└── AI Insights
```

---

# 23. Communication Module

Centralized communication:

```text
In-App
Push
Email
SMS
WhatsApp
```

Events:

- Fee due
- Payment received
- Attendance absence
- Exam result
- Assignment due
- Homework
- Notice
- Emergency
- Admission
- Leave approval

Architecture:

```text
Domain Event
     ↓
Notification Engine
     ↓
Template
     ↓
Channel
     ↓
Delivery
```

---

# 24. Parent App Module

Parent App should be independently licensable.

Features:

- Child profile
- Multiple children
- Attendance
- Fees
- Online payment
- Receipts
- Timetable
- Exams
- Results
- Assignments
- LMS progress
- Notices
- Notifications
- Teacher communication
- AI parent assistant

A school can purchase:

```text
ERP + Parent App
```

without purchasing LMS.

---

# 25. Student App / Portal

Features:

- Timetable
- Exams
- Results
- Assignments
- LMS
- Courses
- Attendance
- Fees
- Notifications
- AI learning assistant

Student App can be an optional module.

---

# 26. Workflow Engine

Configurable workflows:

- Admission
- Student transfer
- Fee concession
- Fee refund
- Teacher leave
- Student leave
- Document approval
- Parent request
- Disciplinary workflow

Architecture:

```text
Trigger
 ↓
Conditions
 ↓
Approval
 ↓
Action
 ↓
Notification
```

---

# 27. Event Tracking Platform

Introduce centralized domain events.

Examples:

```text
StudentAdmitted
StudentPromoted
AttendanceMarked
AssignmentSubmitted
QuizCompleted
ExamResultPublished
FeeDueCreated
PaymentReceived
TeacherAssigned
LeaveApproved
CourseCompleted
ParentMessageSent
```

Each event should contain:

```text
eventId
eventType
organizationId
schoolId
academicYearId
actorId
entityType
entityId
timestamp
metadata
```

---

# 28. Analytics Module

Analytics itself should be a licensable module.

## School Analytics

- Student count
- Attendance
- Academic performance
- Fee collection
- Teacher workload
- LMS engagement

## Organization Analytics

- School comparison
- Academic trends
- Fee collection
- Attendance
- Teacher workload
- LMS adoption
- Student outcomes

Drill-down:

```text
Organization
 ↓
School
 ↓
Class
 ↓
Section
 ↓
Student
```

---

# 29. AI Module

AI should be independently enabled through subscription.

AI architecture:

```text
User
 ↓
Authorization
 ↓
AI Gateway
 ↓
Context Builder
 ↓
Tool Registry
 ↓
LLM
 ↓
Response
 ↓
Audit
```

---

# 30. AI Agents

## Student AI

- Learning assistant
- Weak-topic analysis
- Study plans
- Course questions
- Personalized recommendations

## Teacher AI

- Lesson plans
- Quiz generation
- Assignment generation
- Question generation
- Student analysis
- Class analysis
- Grading assistance

## Parent AI

- Child performance
- Attendance
- Fees
- Timetable
- Assignments
- School information

## Principal AI

- School intelligence
- Attendance analysis
- Fee analysis
- Academic analysis
- Teacher workload
- Intervention recommendations

## Organization AI

- Cross-school comparison
- School performance
- Financial intelligence
- Attendance intelligence
- Academic intelligence
- Executive summaries

---

# 31. AI Entitlements

AI usage should support plan limits.

Example:

```text
BASIC
AI = OFF

STANDARD
AI = OFF

PRO
AI = 5,000 requests/month

ENTERPRISE
AI = 50,000 requests/month
```

Alternatively:

```text
AI Add-on
₹X/month
```

Usage should be metered.

Track:

- AI requests
- Tokens
- Model
- Tool calls
- Organization
- School
- User
- Cost estimate

---

# 32. Organization Intelligence

For organizations with multiple schools:

```text
Organization Dashboard

Schools
Students
Teachers

Attendance
Academic Performance
Fee Collection
LMS Engagement
Teacher Workload
```

AI should identify:

```text
Schools requiring attention
Improving schools
Financial risks
Academic risks
Attendance risks
Teacher workload anomalies
LMS engagement anomalies
```

---

# 33. Operations Modules

Future modules:

## Transport

- Vehicles
- Drivers
- Routes
- Stops
- Student allocation
- GPS
- Transport fees

## Library

- Books
- Copies
- Issue
- Return
- Fines
- Reservations

## Hostel

- Buildings
- Rooms
- Beds
- Allocation
- Attendance
- Hostel fees

## HR

- Employees
- Leave
- Attendance
- Documents
- Departments

## Payroll

- Salary structures
- Payroll
- Deductions
- Payslips
- Tax/statutory integrations as required

Each should be independently enabled through the entitlement system.

---

# 34. SaaS Billing

Platform should support:

```text
Plan
Feature
PlanFeature
Subscription
SubscriptionModule
SubscriptionFeature
AddOn
Usage
Entitlement
```

Example:

```text
ENTERPRISE PLAN
│
├── Student Management
├── Fees
├── Attendance
├── Exams
├── Teachers
├── LMS
├── Parent App
├── Student App
├── Analytics
├── AI
├── Transport
├── Library
├── HR
└── Payroll
```

---

# 35. Entitlement Data Model — Recommended

Recommended conceptual structure:

```text
Plan
 ├── PlanModule
 │      └── Module
 │
 └── PlanFeature
        └── Feature

OrganizationSubscription
 ├── Plan
 ├── AddOns
 └── UsageLimits

SchoolSubscription
 ├── Organization
 ├── School
 ├── Plan
 ├── ModuleOverrides
 └── FeatureOverrides
```

Feature resolution:

```text
System Availability
       ↓
Organization Subscription
       ↓
School Subscription
       ↓
Module Enabled?
       ↓
Feature Enabled?
       ↓
User Permission?
       ↓
Scope?
```

---

# 36. Module Override Rules

The platform must support controlled overrides.

Example:

```text
Plan:
STANDARD

Includes:
Students
Fees
Teachers
Attendance
Exams
```

Organization purchases:

```text
LMS Add-on
```

School A:

```text
LMS = ENABLED
```

School B:

```text
LMS = DISABLED
```

School C:

```text
LMS = ENABLED
AI = ENABLED
```

This allows one organization to operate schools with different product configurations.

---

# 37. RBAC Must Remain Separate from Entitlements

Important rule:

> Subscription answers **"Can this school use the feature?"**

> RBAC answers **"Can this user perform this action?"**

Example:

```text
School has LMS
        ↓
Teacher has LMS access
        ↓
Teacher role has course.create
        ↓
Teacher can create course
```

If LMS is not subscribed:

```text
LMS = DISABLED
```

then even a role with:

```text
course.create
```

must not be able to use it.

---

# 38. Security

Maintain:

- bcrypt
- short-lived access tokens
- refresh-token hashing
- secure httpOnly cookies
- tenant isolation
- permission checks
- Zod validation
- Helmet
- CORS
- audit logs

Add:

- MFA for privileged users
- session/device management
- token rotation
- token revocation
- rate limiting
- brute-force protection
- suspicious-login detection
- security event logging
- approval for sensitive financial actions

AI must never bypass authorization.

---

# 39. Recommended Development Roadmap

## Phase 1 — Current Product Hardening

- Security hardening
- RBAC scopes
- Entitlement engine
- Module catalog
- Feature catalog
- Plan-feature mapping
- Subscription enforcement
- Audit improvements

## Phase 2 — Complete Current ERP

- Exams
- Results
- Report cards
- Promotion
- Communication
- Subscription UI
- Billing
- Documents

## Phase 3 — LMS

- Courses
- Modules
- Lessons
- Videos
- Assignments
- Quizzes
- Progress
- Learning activities

## Phase 4 — Apps

- Parent App
- Student App
- Teacher experience

## Phase 5 — Intelligence

- Event engine
- Student 360
- Teacher 360
- School Analytics
- Organization Analytics

## Phase 6 — AI

- AI Gateway
- Context Builder
- Tool Registry
- Student AI
- Teacher AI
- Parent AI
- Principal AI
- Organization AI

## Phase 7 — Enterprise Operations

- Transport
- Library
- Hostel
- HR
- Payroll

---

# 40. Final Product Model

The final product should look like:

```text
                         ERPLMS
                           │
                    PLATFORM / SAAS
                           │
                ┌──────────┴──────────┐
                │                     │
            SUPER ADMIN           BILLING
                │
         ORGANIZATION
                │
        ┌───────┼────────┐
        │       │        │
      SCHOOL  SCHOOL   SCHOOL
        │
        ├── Student Management
        ├── Parent Management
        ├── Teacher Management
        ├── Academics
        ├── Fees
        ├── Attendance
        ├── Exams
        │
        ├── LMS
        ├── Parent App
        ├── Student App
        ├── Communication
        ├── Analytics
        ├── AI
        ├── Transport
        ├── Library
        ├── Hostel
        ├── HR
        └── Payroll
                 │
                 ↓
             EVENTS
                 │
                 ↓
             ANALYTICS
                 │
                 ↓
                AI
                 │
                 ↓
          SCHOOL INTELLIGENCE
                 │
                 ↓
       ORGANIZATION INTELLIGENCE
```

---

# 41. Core Product Principle

ERPLMS must be:

**Modular enough for a small school.**

**Powerful enough for a premium school.**

**Scalable enough for a multi-school organization.**

**Intelligent enough to become an AI-powered education operating system.**

The platform should never force a small school to buy enterprise functionality it does not need.

At the same time, enterprise customers must be able to activate the complete ecosystem without migrating to another product.

Therefore:

> **One platform. One architecture. Multiple plans. Multiple modules. Multiple school configurations. One connected education data layer.**
