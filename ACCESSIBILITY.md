# Accessibility: can everyone use the app?

Written on 29 December 2026. Accessibility means that people can use the app whatever their eyesight, hearing, hands, language, phone or internet. In a school that includes parents who read only Hindi, a teacher with weak eyesight, and anyone who uses a keyboard or a screen reader (software that reads the page aloud).

## 1. What the rules ask for

- **The world standard is WCAG 2.2, level AA** (October 2023). It covers contrast, names on buttons, keyboard use, language and size of buttons.
- **India uses IS 17802**, which follows WCAG 2.1. The Rights of Persons with Disabilities Act 2016 is the law behind it. In November 2024 the Supreme Court (Rajive Raturi case) said the accessibility rules must be mandatory, not advice. Private companies have already been asked to comply.
- **A new rule that names websites and apps** was reported in 2026 as a draft. We found nothing written only for school software. Ask a lawyer before promising compliance to a school.

Sources: [WCAG 2.2](https://w3.org/WAI/standards-guidelines/wcag/new-in-22/), [Deque on the Indian law](https://www.deque.com/blog/how-the-rights-of-persons-with-disabilities-act-rpwd-impacts-digital-accessibility-in-india), [Law.asia](https://law.asia/digital-accessibility-india/), [The Print on the draft rule](https://theprint.in/tech/global-tech-firms-to-come-under-indias-mandatory-disability-access-rules-face-fines-licence-risk/2997906/)

## 2. How it was measured

The axe checker opened every main page as principal, owner, teacher, student and parent, before and after the changes, on demo data.

| Problem | Before | After |
|---|---|---|
| Text too faint to read easily | 100 places on 7 pages | 0 |
| Button that a screen reader names wrongly (mostly the notification count) | 63 pages | 0 |
| Form field without a name | 18 fields on 5 pages | 0 |
| Table that a keyboard cannot scroll | 1 page | 0 |
| Wrong label on the date button | 1 page | 0 |

The student portal was also checked in dark mode on a very narrow phone (320 pixels): no problems, and nothing runs off the screen.

**What this does not prove:** a checker finds only part of the problems. Nobody has yet used the app with a real screen reader, and no person with a disability has tried it. Pop-up forms were checked by eye, not by the checker.

## 3. Built features and what they need

| Feature | Fixed now | Still to do |
|---|---|---|
| Every page | Tab title and spoken name for each page, "Skip to page" link, correct language for screen readers, no text under 12 px | Try with a real screen reader (NVDA on Windows, TalkBack on Android) |
| Sign in, forgot password | Hindi, and a language button that anyone can find | Sign in with a phone number and code. Many parents have no email. Needs an SMS provider |
| Staying signed in | Reloading was limited to 30 times in 15 minutes for one internet address, so a whole school could be signed out. Now each sign-in has its own limit, and a weak connection never signs anyone out | |
| Parent and student portals | Fully in Hindi and English | School names, notices and subjects stay in the language the school typed |
| Student admission, library desk, move to next year | Every field has a name; errors are read out with the field | Hindi. Admission is long: split it into steps and save a draft |
| Timetable, results, fees | Readable colours; wide tables scroll with the keyboard | Hindi for the staff pages |
| Payroll, library, leave | Rows open with the keyboard, not only the mouse | Hindi |
| Attendance taking | Passed the checker | Hindi for the older labels. Marking without internet works when the page is already open |
| Notices | Class notices go only to that class | Hindi and English versions of one notice, and read-aloud |
| Documents | Clear names on download buttons | Tell schools to upload readable files, not only photos of paper |
| Lessons | Text lessons read well | Captions when videos are added |
| Staff, owner and Super Admin portals | Same fixes as every page | Hindi: about 40 screens are English only |

## 4. What to do next, in order

1. Hindi for the pages teachers use every day: attendance, marks, timetable, home.
2. One hour of testing with a screen reader and with two or three real parents.
3. Phone number sign-in, once an SMS provider is chosen.
4. Admission in steps, with a saved draft.
5. Hindi for the rest, then other languages.

## 5. For developers

- Write text as `w("English sentence")` with `useSay()` from `frontend/src/lib/words.ts`, and put the Hindi in `frontend/src/locales/hi-words.json`. A test fails if one is missing.
- Use `FormField` for every field. It ties the label and the error to the control.
- Do not make text lighter with `opacity`. Use `text-muted-foreground`.
- Give an icon-only button an `aria-label`. If the button also shows text or a count, the label must include it.
