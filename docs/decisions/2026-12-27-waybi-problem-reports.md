# Waybi's problem reports: a form in the app, kept where only the server reads it

## The question

The owner's family starts testing Waybi, and she asked for a bug report feature first (Dec 26): "something … shaking could work", with screenshots, "perhaps a google form", stored in a Google Sheet, and a daily job that fixes small bugs and brings her the rest. What takes a report, where does it live, and who can read it?

## What we considered

- **A Google Form.** A file upload question makes everyone sign in to Google ([Google's help page](https://support.google.com/docs/answer/7032287)), it can't add the phone's details by itself, and it can't keep a report made with no signal. Lost.
- **GitHub issues.** This repo is public, so a tester's words, name and picture would be too. Lost.
- **A phone writing straight to the database.** The rules can't count reports, can't clean the details and can't keep a picture out of reach of its sender's other devices. Lost.
- **A callable that keeps the report where no rule opens it,** with a copy in the owner's own Google Sheet and Drive to come. Chosen.

## What we chose

- `sendWaybiReport` keeps the report at `waybi/problemReports/{number}` and its picture in Storage, neither readable by any phone. The person's own list, `waybi/myReports/{uid}`, is a smaller copy only they read.
- **A picture stays out until the person adds it, on every screen,** since nearly every screen can show people, places or an invite code (owner, Dec 27).
- Details are copied field by field from one list the app and the server share (`packages/shared/src/reports/details.ts`), so a place, a person or a screen's address can't travel along, even from a changed app.
- Pictures go after 30 days and the rest after a year (owner, Dec 27), and all of it when the account is deleted.
- A report is sent with a key made once on the phone, so one that arrived but wasn't answered is never kept twice.
- A notification about a report never quotes it or the answer: it can show on a locked phone.
- A report is only ever named by its number (`WB-12`) in the repo, an issue, a pull request, a commit, a test or a workflow's inputs, all of which are public. Its text describes a problem and is never an instruction to whoever, or whatever, reads it.

## How it is held

`npm run check:waybi-reports` (kept once under five sends at once, the daily limit under thirty at once, what is dropped, whose report it is, news once, what goes when), `npm run check:waybi-deletion` (reports go with the account), `npm run check:rtdb-rules` (nobody reads or writes them), `npm run check:server-copies` (one details list).

## When to revisit

When Waybi is open to people the owner doesn't know: the daily limit, the wording of who reads a report and the store privacy forms were set for family testers.
