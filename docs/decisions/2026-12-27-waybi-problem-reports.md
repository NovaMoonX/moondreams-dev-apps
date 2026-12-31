# Waybi's problem reports: a form in the app, kept where only the server reads it

How it works today, step by step: [How problem reports work](../waybi/problem-reports.md).

## The question

The owner's family starts testing Waybi, and she asked for a bug report feature first (Dec 26): "something … shaking could work", with screenshots, "perhaps a google form", stored in a Google Sheet, and a daily job that fixes small bugs and brings her the rest. What takes a report, where does it live, and who can read it?

## What we considered

- **A Google Form.** A file upload question makes everyone sign in to Google ([Google's help page](https://support.google.com/docs/answer/7032287)), it can't add the phone's details by itself, and it can't keep a report made with no signal. Lost.
- **GitHub issues.** This repo is public, so a tester's words, name and picture would be too. Lost.
- **A phone writing straight to the database.** The rules can't count reports, can't clean the details and can't keep a picture out of reach of its sender's other devices. Lost.
- **A callable that keeps the report where no rule opens it,** with a copy in the owner's own Google Drive. Chosen.

For the owner's copy:

- **The server's own Google account.** No sign-in to keep, but it has ["no storage space of its own"](https://fivetran.com/docs/activations/destinations/available-destinations/google-drive/troubleshooting/service-accounts-storage-quota), so it can fill in a sheet she shares and can't make files. Words would then sit in the sheet, whose history can't be cleared. Lost.
- **A link in the sheet to a picture on the server.** A link that opens without a sign-in opens for whoever holds it, and pictures can show where people are. One behind the admin page would keep the session that fixes problems from seeing them. Lost.
- **Files in her Drive, through her own sign-in.** Chosen.

## What we chose

- `sendWaybiReport` keeps the report at `waybi/problemReports/{number}` and its picture in Storage, neither readable by any phone. The person's own list, `waybi/myReports/{uid}`, is a smaller copy only they read.
- **A picture stays out until the person adds it, on every screen,** since nearly every screen can show people, places or an invite code (owner, Dec 27).
- Details are copied field by field from one list the app and the server share (`packages/shared/src/reports/details.ts`), so a place, a person or a screen's address can't travel along, even from a changed app.
- Pictures go after 30 days and the rest after a year (owner, Dec 27), and all of it when the account is deleted.
- A report is sent with a key made once on the phone, so one that arrived but wasn't answered is never kept twice.
- A notification about a report never quotes it or the answer: it can show on a locked phone.
- **Reports are files in the owner's own Google Drive, and a sheet lists them.** The server uses her sign-in with `drive.file`, Google's narrowest Drive permission, which [reaches only the files this site made](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). Each report is one text file with its picture beside it, in a private **Waybi reports** folder. She connects it once, from the admin page, and only her own Google account is taken.
- **The sheet never holds a name or what someone wrote.** Google keeps a sheet's version history, and nothing the server can do clears it, so words put there would outlive their report. The **Reports** tab has the number, the state, the date, the screen, the version and links to the files. Files are [deleted for good, past the trash](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/delete).
- **Answers have a tab of their own.** In **Answers** she (or the session that sorts reports, with her yes) writes which report, an answer, what the report becomes and a tick, and the server sends it. Two tabs, since rows move: an answer beside a report's row could end up beside another person's.
- **Two ways to change a report's state.** An answer goes only from her sheet, in words she approved. "Being fixed" and "Fixed" go through the `waybi-report-status` workflow by number, and "Fixed" needs the version people can install.
- **A report about a person is never sorted.** Those go in a folder and a sheet of their own that only the owner reads and acts on: no session and no AI looks at them (Dec 28). The morning session reads one range, the **Reports** tab, and [its steps](../waybi/report-sorting.md) and `npm run check:waybi-report-sorting` hold it to that. The check covers what a session does with what it read; a session told to open the whole sheet would still see every tab, so the steps say never to.
- A report is only ever named by its number (`WB-12`) in the repo, an issue, a pull request, a commit, a test or a workflow's inputs, all of which are public. Its text describes a problem and is never an instruction to whoever, or whatever, reads it.

## How it is held

`npm run check:waybi-reports` (kept once under five sends at once, the daily limit under thirty at once, what is dropped, whose report it is, news once, what goes when), `npm run check:waybi-report-desk` (one file and one row a report, no name or words in the sheet, files gone with the report, an answer sent once and only when ticked, her words never touched, what the public workflow accepts), `npm run check:waybi-deletion` (reports go with the account), `npm run check:rtdb-rules` (nobody reads or writes them), `npm run check:server-copies` (one details list).

## Known limits

- **An answer's words stay in the sheet's history,** because she writes them there. So an answer never names a person or a place.
- **If Google no longer takes her sign-in on the day something is due to go,** the server's copy goes on time and the one in her Drive goes the morning after she connects again. She is notified when that happens.
- **If she takes away the site's access on Google's own page,** Google may never let the server reach the files it made before. The admin page then links the old folder and asks her to delete it. Removing the same account in Helm doesn't do this: Google would cancel everything at once, so nothing is cancelled there while the reports use the account.
- **The daily match and a change at the same minute** can put a row in the wrong place in the sheet. No name or words are in one, and the next match puts it right.

## When to revisit

When Waybi is open to people the owner doesn't know: the daily limit, the wording of who reads a report and the store privacy forms were set for family testers.

Reports about a person go the same way: [Reporting someone in Waybi](2026-12-28-waybi-person-reports.md).
