# Reporting someone in Waybi

How it works today, beside problem reports: [How problem reports work](../waybi/problem-reports.md#reports-about-a-person).

## The question

How does a person tell us that someone else in Waybi scares them, isn't who they say, or put up something hateful, and who reads it? Google Play and Apple both ask for a way to report a person and what they add, and for an answer in good time. Blocking alone tells nobody.

## What we considered

- **An email to the support address.** Lost: it names nobody we can find, needs a mail app, and stays in a mailbox past any date we promise.
- **A form of its own, with its own storage.** Lost: a second way in means a second set of limits, deletion steps and mistakes.
- **The way a problem report goes, with who it is about in place of the phone's details.** Chosen (Nova, Dec 28, on the drawings: "Yes to all").

For the owner's copy:

- **The same tab as problems.** Lost: a session sorts that tab each morning, and nobody but the owner should decide anything about a person.
- **A People tab beside it.** Built first, then lost: a session told to open the sheet would still see every tab.
- **A private folder and sheet of their own, their own numbers (`WP-3`) and their own place in the database.** Chosen: what sorts the problems never holds anything that leads to one. A first line in each file still says that only the owner acts on it.

## What we chose

- **Report** is on the sheet that opens from a person's page and a circle's list, beside **Block**. Four reasons, words if they want, **What's sent**, Send. Someone blocked can be reported too.
- `sendWaybiReport` takes `about` (`{ uid, name, reason }`). The server looks up the name and picture as the sender sees them now, so a changed app can't send others in their place. If the two share no circle any more, the name is the one the app knew and there is no picture. It keeps no detail of the phone, no place and no circle.
- Everything else is the problem report's: 20 a day for both together, a picture kept 30 days and the rest a year, gone with the sender's account. **It also goes with the account of the person it is about.** One sent after that account's deletion began, or once it is over, is refused, and the sender is told why. Where the sign-in stays for the site's other apps, it is kept with no name.
- **No AI reads one.** The app and the privacy page say so. Nothing in the code sends one anywhere but her Drive.
- **The sheet holds no name and no word anyone wrote**, since Google keeps a sheet's history and it can't be cleared. Those are in the report's own file, which is deleted for good with it.
- The folder and the sheet, **Waybi reports about people**, make themselves when the first one comes in, with the sign-in given for problem reports. They are the owner's and shared with nobody.
- **The person reported is never told**, by a notification, a screen or a changed number.
- The sender's own copy says what was wrong and never who. **Your reports** lists it as **About a person**, in case someone else picks up the phone.
- The owner is notified on her phone when one comes in, once, with no name or reason, because the app says most are read within a day.
- She answers from that sheet's own **Answers** tab. The sender then sees **Answered**, never "Fixed" or "Staying the same", and the public `waybi-report-status` workflow can't move one.
- After Send the screen says thanks only once the server has the report, points to emergency services, and offers **Block** too.

## Taking something down, or closing an account

There is no button for this yet; the owner does it in the Firebase console, from the report's number. `waybi/personReports/{number}/about/uid` in the Realtime Database is the account.
- **Close the account:** Authentication, that user, **Disable account**. It also closes their other Moondreams Dev apps. Their phone can go on sharing for up to an hour, until its sign-in is renewed.
- **Take down a picture:** remove `waybi/myPhoto/{uid}` and `waybi/circlePhotos/{circle}/{uid}`.
- **Take down a name:** clear `name` in `waybi/circles/{circle}/members/{uid}`.

## Known limits

- The reason (one of four, with no name) stays in the sheet's version history, which Google keeps.
- What the owner writes in **Answers** leaves the sheet once it is sent, but Google keeps it in the sheet's history. So an answer there shouldn't name anyone.
- Someone reported can make their report go by deleting their account. That takes 14 days, and the report is read long before.
- The owner's notification needs Waybi on her phone, signed in as the owner. Without it the report is in the sheet, and the log says she wasn't told (`waybi.reports.ownerNotTold`).

## How it is held

`npm run check:waybi-reports` (what is kept and what is not, whose name and picture, who it goes with, the owner told once), `check:waybi-report-desk` (its own sheet, no name or words in it, neither sheet takes the other's reports, never moved by the public workflow), in the app `npm run reports:check` (the same reasons on both sides, no name in the list, thanks only once it arrived) and `blocks:check`, and the screens flow `report-person`.

## When to revisit

When Waybi is open to people the owner doesn't know: one person reading every report within a day won't hold, and closing an account needs a button that asks twice and tells the person.
