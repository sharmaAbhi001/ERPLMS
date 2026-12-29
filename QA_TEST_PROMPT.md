Task: Test this whole ERP LMS app with demo data, like a real QA tester. Find all bugs and note them in TEST_REPORT.md. Do NOT fix anything.

## MOST IMPORTANT RULE: only test and note bugs
- Do not fix any bug, not even a one-line fix.
- Do not edit any file inside backend/src, frontend/src or backend/prisma. Do not change config or packages to make a test pass.
- You may only add: a test folder, a demo seed script inside it, a separate test env file, and TEST_REPORT.md.
- When you find a bug, write it in TEST_REPORT.md immediately, then continue with the next test.
- If a bug blocks a test, write "Blocked by BUG-00X" and move on.
- If the app does not start at all, stop and tell me. Do not repair it.

## Safety rules
1. Never touch the live server, the live database or my current database. Create a separate local database named erplms_test with its own env settings. Keep Redis separate or turn it off.
2. Before any migrate, seed, reset or delete command, show me the database host and name (hide the password) and wait for my OK.
3. Use BILLING_PROVIDER=mock. Do not send real emails or WhatsApp messages. Leave OPENAI_API_KEY empty.

## Read first
BUILT_FEATURES.md, REMAINING_FEATURES.md, APP_FEATURES.md. Test only what is built. Do not report features listed in REMAINING_FEATURES.md as bugs.

## Step 1: Setup
Run git status and note the starting state. Check how the project runs. Show me a short test plan and the database details. Wait for my OK.

## Step 2: Demo data
Make a seed script that is safe to run again. Use fake Indian names and example.com emails.
- 2 organizations. Org A has 2 schools, Org B has 1 school.
- Different plans: one BASIC, one ENTERPRISE.
- Per school: 1 current academic year, 1 next year, 3 classes, 2 sections each, subjects, 10 students per section.
- Users for every role: super admin, org owner, org admin, org staff, school admin, accountant, academic coordinator, staff, teacher, student, parent.
- One parent with 2 children.
- Fees: paid, partial, overdue and advance payments.
- 2 weeks of attendance with all statuses, timetable, one published exam, one unpublished exam, LMS course, assignment, quiz, notices.
Save test logins in a local file that git ignores.

## Step 3: Test in a real browser (use Playwright)
Log in as each role and test:
- Login, logout, wrong password, page refresh, suspended organization
- Super admin and organization pages: schools, staff, roles and permissions, plans, billing
- Admission with parent login, promotion, roll numbers
- Fee structure, dues, full / partial / advance payment, receipt, reports
- Attendance take and lock
- Timetable and teacher clash
- Exam create, marks entry, publish, report card
- LMS course, lesson, assignment submit and grade, quiz
- Notices, import wizard with rollback
- Transport, library, hostel, HR, payroll
- Student and parent portals
Also check: empty forms, wrong input, double click on submit, console errors, failed API calls, light and dark mode, mobile width 390px.

## Step 4: Test security through the API
- A student or parent must not see another student's data, even by changing IDs in the URL.
- Org A users must not see or change Org B data. School 1 staff must not reach School 2.
- A role without permission must get 403, even if the button is hidden.
- A BASIC school must not use modules outside its plan.
- An unpublished exam result must not be visible to a student or parent.
- Check whether a teacher can see classes not assigned to them. Report what happens, do not assume it is a bug.

## Step 5: Check calculations
Work out the expected values yourself and compare with the app: fee total, paid, outstanding, advance, aging report, attendance %, exam total and %, dashboard numbers.

## Step 6: Report format (TEST_REPORT.md)
- Summary at the top: passed, failed, blocked, not tested (with reason)
- Number every bug: BUG-001, BUG-002, and so on. If the same bug appears in many places, write it once and list all the places.
- For each bug: severity (Critical / High / Medium / Low), role, page or API, steps, expected result, actual result, screenshot, likely file, suggested fix in words only
- Places where the docs and the app do not match
Mark something as passed only if you really ran it.

## At the end
Sort the bugs by severity. Run git status again and show me that no application code was changed. Then stop. Do not start fixing.
