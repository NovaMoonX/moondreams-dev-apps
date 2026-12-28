# Waybi's rules, and the words it doesn't allow

## The question

Google Play asks that people agree to rules before they add anything others can see, in a step that can't be skipped and is apart from the privacy policy. Apple asks for a way to keep unkind words out. What does the smallest honest version look like in an app for families?

## What we considered

**Where the rules are agreed to**
- **A line under the sign-in buttons ("By signing in you agree…").** Lost: nobody reads it, it can't show the points, and it isn't a step.
- **A sheet over the map.** Lost: the app is already running behind it.
- **A screen of its own, after signing in and before anything else.** Chosen (Nova, Dec 28, on the drawings: "Yes to all").

**What counts as a yes**
- **Only the server's record.** Lost: someone with no signal couldn't open Waybi.
- **A copy on the phone, and the record behind it.** Chosen.

**Unkind words**
- **An outside service that reads every name and photo.** Lost for now: it sends a family's names to one more company. If Apple asks for a check on photos, that comes back to the owner.
- **The word list in the repo.** Lost: the repo is public.
- **A mark for each word (a hash), from a list kept in the project's own files.** Chosen. Someone set on it can work the words out; it only keeps them from being read.

## What we chose

- `src/app/rules.tsx`: four short points, **Read the full rules** (`/waybi/rules`), **I agree**, **Sign out** and **Delete account**. A route with its own guard, so nothing else can open until they agree: no permission asks, no first start of location, no invite, no notification's screen, no shake to report. An invite link opened first still waits and opens after.
- `waybi/rulesOk/{uid}` = `{ version, at }`, written and read only by that person, on the server's clock. It goes with the account, and a phone never writes back one that did. Signing out forgets the phone's copy.
- Someone already in Waybi is asked once, after they update. While it is up their circles go on seeing what they share, as before, so the screen has **Take a break from all circles**, the same as **Time for an update** (#1912). **Sign out** stops the phone sending anything more; their circles keep the last spot, with its time, as after any sign-out.
- **Nobody has to agree to delete their account.** Apple's guideline 5.1.1(v), read Dec 28: "If your app supports account creation, you must also offer account deletion within the app."
- The words live in `packages/shared/src/waybi/copy/rules.ts`. A change that matters raises `WAYBI_RULES_VERSION`, and everyone is asked again; a typo doesn't.
- `hasBlockedWord` (`packages/shared/src/waybi/words`) looks at whole words in a circle's name and a place's name as they are typed, and at the name from someone's sign-in: that name is left out of circles and notifications, on the phone and on the server, and they join with no name. A report keeps it, since the name can be what's wrong. The list has slurs, sexual and threatening words, not everyday swearing, and leaves out words that are also a real name or place where we know of one.
- **This ships after blocking and reporting.** Rule 5 says "You can block or report anyone from their page", so the words can't be live before that is true.

## Known limits

- No lawyer has read the rules (the owner knows, Dec 28).
- The word check is in English and is easy to get around. Reporting and blocking are what really protect people.
- The app asks, not the database: an old version of Waybi keeps working without a yes until the release that has the rules asks it to update.
- A photo is not checked by itself. It can be reported, and it goes from view when you block someone.

## How it is held

`npm run rules:check` (who is asked and when, the approved points, nothing ahead of the rules), `routing:check` (every way in and out lands on a screen), `check:way-forward`, `check:waybi-words`, `check:server-copies`, `check:waybi-copy` (the rules written once), `check:rtdb-rules` (the `rules:` rows), `check:serving` (the page reads without scripts), and the screens flow `rules`.

## When to revisit

When Waybi opens to people the owner doesn't know, when it is offered in another language, or when a store asks for more.
