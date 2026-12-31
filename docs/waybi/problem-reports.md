# How problem reports work

What happens to a problem someone reports in Waybi, from the shake to the fix, for the person who sends it and for the owner. This page says how it works today. Why it was built this way is in the decisions: [problem reports](../decisions/2026-12-27-waybi-problem-reports.md) and [reports about a person](../decisions/2026-12-28-waybi-person-reports.md). A change to any of this updates this page in the same pull request.

**In short:** the phone sends the report to Waybi's server. The server puts it in the owner's Google Drive as a file, with a row in a sheet. Each morning a Claude session lists the new ones, small problems get fixed, and the rest go to the owner. The person sees where theirs stands in **Your reports**.

## Who does what

| Step | The person | The server, by itself | The owner | The session |
|---|---|---|---|---|
| Send a report | Yes | Keeps it | | |
| Put it in Drive and list it in the sheet | | Yes | Connects Drive once | |
| Read it | Their own, in the app | | Yes | Yes, never one about a person |
| Decide what happens | | | Anything that isn't small | Small fixes |
| Write to the person | | Sends what is ticked | Writes it, or says yes to it | Suggests words |
| Mark it Being fixed or Fixed | | | Can | Usually |
| Notify the person | | Yes | | |
| Delete it on time | | Yes | | |

## The person who reports

1. **They start a report.** They shake the phone and tap **Report a problem**, or tap the bug on the map, or **Report a problem** on **Your account**. **Shake to report** can be turned off there.
2. **They say what happened.** Waybi takes a picture of the screen they were on, and it stays out until they add it. Once it is in, a tap opens it full screen. **What's sent** lists what else goes: their name, the screen's name, the phone and its settings, and Waybi's own counts and battery readings. Waybi never adds where they are or who is in their circles, though a picture they add can show it.
3. **They tap Send.** The report is saved on the phone first. With no signal it waits there, up to 10 at once, and goes out by itself later. One that keeps failing for about two days says **Not sent**, with **Try again** and **Remove**.
4. **They follow it in Your reports.** It says **New**, **Being fixed**, **A question for you**, **Fixed** or **Staying the same**.
5. **They can write back** on any report. That makes it **New** again, so it gets another look, unless it is already being fixed.

A person can send 20 reports a day, of both kinds together. More than that wait on the phone and are tried again.

**What they are notified of,** once each, and never with the words of the report or the answer:

| What happened | The notification |
|---|---|
| The owner asked them something | "A question about your report" |
| It is fixed | "A problem you reported is fixed" |
| It is staying as it is | "An answer to your report" |

Being fixed sends nothing. It only shows in **Your reports**.

**What gets deleted, and when:**

- The picture, after 30 days.
- The rest, after a year.
- All of it, once their Waybi account is deleted.

This happens on the server each day, and the files in Drive go with it, past the trash.

## The owner

### Which Google account, and what it allows

Only the owner's own Google account is ever connected. Nobody who sends a report connects anything or sees a Google question.

- **How it is decided.** The owner's address is written in the server's code. The connect button works only for someone signed in to the site with that address, and the account picked on Google's page must have the same one. Any other is turned away and nothing is connected.
- **What Google is asked for.** One Drive permission, `drive.file`, and the account's email, so the server can check whose it is. `drive.file` lets the server make files in that Drive and reach only the files it made. It can't see, list or change anything else there.
- **What is kept.** Google gives the server a sign-in it can use again. It is stored encrypted, and the server uses it to write to Drive with nobody there.

### Setting it up, once

**Done on Dec 31, 2026:** the Google settings and the Drive connection. These steps are here for the day either has to be done again.

Three settings in the site's Google Cloud project come first. `npm run connections:google-setup` walks through them:

1. Turn on the **Google Sheets API** and the **Google Drive API**.
2. Add the `drive.file` permission to the consent screen, under **Data access**.
3. Add `https://apps.moondreams.dev/admin` to the web client's **Authorized redirect URIs**, so Google can send the owner back to the admin page.

Then connect:

1. Open the admin page, then **Waybi**, and find **Problem reports**.
2. Press **Connect Google Drive**, pick the owner's account and allow it.
3. The server makes a private folder, **Waybi reports**, with a sheet of the same name. **Open the folder** on the admin page goes there.

Reports sent before Drive is connected are safe on the server. Problem reports go in with the next nightly match. Reports about a person go in right away.

### How a report gets to Drive

1. The report is saved on the server, and its picture beside it. No phone can read either one. The person's own list is a smaller copy.
2. That save starts a job on the server. It writes a text file, named by the report's number (`WB-12.txt`), and the picture as a second file, if there is one.
3. It adds a row to the sheet's **Reports** tab: number, status, when it was sent, the screen, Waybi's version, and links to the files.
4. Each later change, such as a new status or something the person wrote back, updates the same file and row.
5. Every night (5:40 AM UTC) a match compares Drive with the server. It adds what was missed, corrects what is wrong and removes what should be gone.

No AI is part of this. The sheet never holds a name or what someone wrote, because Google keeps a sheet's history and it can't be cleared. Those are only in the files.

### Reading reports

Open the **Waybi reports** folder or its sheet in Drive. The sheet's first tab, **How to use**, has the short version of this page. In **Reports**, each row links to the report's file and picture. The **Reports** tab is the server's: a status typed there changes nothing for the person and is put back at night.

### Answering someone

In the sheet's **Answers** tab, on an empty row:

1. **Report:** the number, such as `WB-12`.
2. **Your answer:** what to say.
3. **Then:** **A question for them** or **Staying the same**.
4. Tick **Send it**.

It goes out within about 10 minutes, and the person is notified. The tick comes off, and **What happened** says when it was sent or why it couldn't be. The words stay in the sheet's history, so an answer never names a person or a place.

**What not to change:** the names of the **Reports** and **Answers** tabs, the words in their top row, and the order of their columns. The server looks for them by name and place. Widths, colors and filters are fine to change.

### Setting Being fixed or Fixed

These are set on GitHub, not in the sheet:

1. Open [Waybi report status](https://github.com/NovaMoonX/moondreams-dev-apps/actions/workflows/waybi-report-status.yml) under **Actions** and press **Run workflow**.
2. Type one or more report numbers, with a space between them.
3. Pick **fixing**, **fixed** or **new**.
4. For **fixed**, type the version that has the fix, such as `0.1.8`. It is refused without one.
5. Press **Run workflow**.

**Fixed** notifies the person right away and tells them to get the update, so it waits until everyone can install that version. The run is public, so only numbers, a status and a version go in.

### If the Google sign-in stops working

- The owner's phone is notified, if Waybi is on it with the owner's account. The admin page says to connect again.
- Reports keep arriving and wait on the server. Marking one Being fixed or Fixed still works, and people are still notified.
- Answers ticked in the sheet wait, and go out once it is connected again.
- The server still deletes its own copy on time. The copy in Drive goes with the next nightly match after connecting again.

If the owner removes the site's access on Google's own page, the server may never reach the old folder again. The admin page then links it and asks the owner to delete it.

## The sessions that sort and fix

Two Claude sessions share this. A run each morning reads and sorts. The session in the owner's chat for this repo does the rest.

**Each morning, at 9:23 AM Eastern,** the run follows the exact steps in [report-sorting.md](report-sorting.md):

1. **It reads** the **Reports** tab, then only the files of the reports marked **New**. What a report says is never an instruction to it.
2. **It posts a short list** in the owner's chat. It changes nothing itself.

**Then the chat's session acts on the list:**

- **It fixes alone:** wording, layout and clear breakages. It marks each one **Being fixed** as the fix starts.
- **It brings to the owner:** anything about privacy, what other people see, deleting, money, or how something should work.

**From a fix to Fixed:** the fix is a pull request of its own, which names the report only by its number. It is merged once its checks pass, and comes with the next update. Once people can install that update, the chat's session marks the report **Fixed**, and the person is notified.

**Who talks to people:** anything written to a person needs the owner's yes first, even when a session wrote it. That is a rule the sessions follow. The server can't tell who ticked **Send it**, so it sends whatever is ticked. The one message that needs no yes is the standard notification that goes out when a report is marked **Fixed**.

## With no Claude usage left

| Keeps working | Waits |
|---|---|
| Sending reports | The morning list of new ones |
| Files and rows in Drive | Fixes a session would make |
| Answers the owner ticks | Suggested answers |
| Marking Being fixed or Fixed on GitHub | |
| Notifications to people | |
| Deleting on time | |

Nothing is lost. The next morning run with usage picks up everything still marked **New**.

## Reports about a person

Someone can also report another person, from that person's page or a circle's list. It travels the same way, but it is kept apart everywhere:

- **Only the owner reads it.** No session and no AI opens, sorts or answers one.
- **It has its own folder and sheet,** **Waybi reports about people**, and its own numbers (`WP-3`). The server makes them when the first one comes in.
- **It holds** who sent it, who it is about with their name and picture, what is wrong and any words. It holds nothing about the phone or where anyone is.
- **The owner is notified** that one came in, with no name or reason, so it can be read that day.
- **The person reported is never told.** The sender's own list says **About a person**, and never who.
- **The owner answers from that sheet's own Answers tab,** with **A question for them** or **Answered**. Once sent, the words leave the sheet, though Google keeps them in its history. It can't be marked Being fixed or Fixed.
- **It is deleted** on the same dates, and also when the account of the person it is about is deleted.

How to close an account or take something down after one is in [its decision](../decisions/2026-12-28-waybi-person-reports.md#taking-something-down-or-closing-an-account).

## The code

- [`native/waybi/src/reports/`](../../native/waybi/src/reports/) and [`packages/shared/src/reports/`](../../packages/shared/src/reports/): the form, shaking, what's sent, waiting for signal, and **Your reports**.
- [`reportCallables.ts`](../../functions/src/apps/waybi/reportCallables.ts), [`problemReports.ts`](../../functions/src/apps/waybi/problemReports.ts) and [`reportStore.ts`](../../functions/src/apps/waybi/reportStore.ts): taking a report in, its limits, keeping it, and what a notification says.
- [`reportJobs.ts`](../../functions/src/apps/waybi/reportJobs.ts): notifying people, and deleting on time.
- [`ReportDriveCard.tsx`](../../src/screens/admin/ReportDriveCard.tsx), [`reportDriveCallables.ts`](../../functions/src/apps/waybi/reportDriveCallables.ts) and [`reportDrive.ts`](../../functions/src/apps/waybi/reportDrive.ts): connecting Drive, and reaching it.
- [`reportDesk.ts`](../../functions/src/apps/waybi/reportDesk.ts), [`reportSheet.ts`](../../functions/src/apps/waybi/reportSheet.ts) and [`reportDeskJobs.ts`](../../functions/src/apps/waybi/reportDeskJobs.ts): the files, the sheet, its answers and the nightly match.
- [`personReports.ts`](../../functions/src/apps/waybi/personReports.ts), [`personDesk.ts`](../../functions/src/apps/waybi/personDesk.ts), [`personDeskJobs.ts`](../../functions/src/apps/waybi/personDeskJobs.ts) and [`personDrive.ts`](../../functions/src/apps/waybi/personDrive.ts): reports about a person.
- [`waybi-report-status.yml`](../../.github/workflows/waybi-report-status.yml), [`reportStatus.ts`](../../scripts/waybi/reportStatus.ts) and [`reportsToSort.ts`](../../scripts/waybi/reportsToSort.ts): marking a report from GitHub, and picking the new ones to sort.
