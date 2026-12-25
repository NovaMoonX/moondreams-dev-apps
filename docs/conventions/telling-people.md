# Telling people what's new (native apps)

Part of the repo conventions (see `CLAUDE.md` "Read before you touch"). These files are the source of truth; nothing else keeps a copy.

How an app under `native/` tells the people who use it about a change they should know of (owner, Dec 25: "we should establish how we'll surface updates in Waybi… Should be part of the process for every native app"). Every change gets **one** pattern from the table, picked by what kind of change it is, never by how proud we are of it. It builds on the per-version What's new list in `mobile-release.md` "Telling people what changed", which stays the one record of what a version brought.

**The idea in one line:** people open an app to do something, so news waits quietly beside it, one thing at a time, and nothing about who sees them changes until they say yes.

## Which change gets which pattern

| The change | How people hear about it | When it shows | How it goes away |
|---|---|---|---|
| **Something new worth knowing** | A small **What's new card** on the app's home: "New in Waybi", the one biggest thing, **See**, and ×. **See** opens the What's new page | Once per version, once home has loaded | **See**, ×, or 14 days |
| **Fixes and small touches** | A line on the **What's new page** only | It's there when they look | It stays in the list |
| **A new thing on a screen people already use** | A **New** tag beside its name, and a dot on the tab that holds it | From the first time they could see it | They open it, or 30 days after they first saw the tag |
| **Something they already do now works another way** | A **tip** right above it, one or two sentences and **Got it** | When they're on that screen | **Got it**, doing the thing, or 30 days |
| **Something that would let others see more of them, or use what we keep about them in a new way** | A **question**: a card on home whose button opens a screen saying who sees it, what they see and for how long, with a yes and a **Not now** | Once, only to people it applies to. It is off until they say yes | Their answer or ×. It then waits as a quiet row where that setting lives, and never asks again by itself |
| **Others now see less of them, or see it differently** | The first line of that version's What's new page, with a way to check it | Every version (see "Who sees you comes first") | It stays in the list |
| **Something the app needs is missing** (a permission) | The banner where it matters (`mobile-design.md` "Every permission has its moment and its refusal") | Until it's fixed | Fixing it |
| **A new version is out** | The full update screen, with its button (`mobile-release.md` "Builds, testers and the update prompt"). Every release blocks older versions (owner, Dec 25: "just block users as we do today") | As soon as their phone can get the update | Updating |

Two more, for completeness:

- **Something is wrong on our side** (Live is slow for everyone): a banner that leaves by itself once it's fixed. No app under `native/` has one; build it the first time one is needed, on Angelia's server-set message (`appConfig/broadcastMessage` in the Angelia repo).
- **Notifications are never used for app news.** They're for a person's own people and things, and for something that stopped working for them. Apple allows promotion by notification only to people who opted in ([App Review Guidelines 4.5.4][review]), and each one we spend on news makes the ones that matter easier to turn off.

## Rules for all of them

- **Nothing opens by itself over what the person came for.** No pop-up on opening. The two exceptions are in the table: the update screen, and a missing permission the app can't work without. The owner picked the small card over a pop-up for What's new (Dec 25).
- **One at a time, and at most one new one a day.** When several are ready: the update screen, then a missing permission, then a question, then the What's new card, then tips. The rest wait for another day. A **New** tag is quiet, so it doesn't count toward the day, but a screen carries at most one: two new things together get one tag on their group.
- **Not on arrival from somewhere else.** Someone who came from a notification, an invite or a shared link came for that. News waits for the next time they open the app. Nothing shows over a sheet, a keyboard or a screen that is asking something else.
- **New people see none of it.** Whatever was there when they joined isn't new to them. A phone starts at the version it first opened the app on.
- **Only people it applies to.** A question about sharing more is never put to someone who shares nothing (Waybi's Linda), and a tip about a changed step only shows to someone who has the thing it changed.
- **What someone has seen is kept on their phone only.** Nothing about it is saved to their account, so a second phone may show the same news once more. The answer to a question is the setting itself, which already lives with the account, so a yes or no is never asked twice.
- **Skipped versions share one card.** It names the newest version's first entry, and the page lists them all. A version older than 90 days gets no card.
- **Everything has an end date.** A tag, tip or question is added with the version it came in and the day it stops. The PR that bumps the version takes out the ones that are over.
- **It can always be found again.** What's new has its own row in the app's account or settings, listing every version.

## Who sees you comes first

For an app where people see each other (Waybi), every version's What's new page opens with one plain line on what changed in what others see: "Nothing new is shared about you in this update.", or what changed and a button to check it ("Family now sees when you arrived, not only that you're there." with **See who sees you**). The PR that bumps the version writes it (`whoSeesYou` in the app's `whatsNew.ts`) from every merged PR's principles section, and it has to be true. The release run stops without it. When it can't say "nothing new", the change that lets others see more was already a question the person answered yes to, or it doesn't ship.

This is also why the question isn't a notice. Closing a message isn't agreeing: Google Play asks for a clear yes before new use of personal data and doesn't count tapping away ([User Data policy][play]), and Apple says data collected for one purpose isn't used for another without asking ([5.1.2][review]).

## Words and looks

- **Say what they can do now, not what we built.** "Share with one person", not "Introducing one-to-one sharing". No "exciting", no version number on the card.
- **An entry with a place to go has a button that goes there** ("Try it", "Show me"). A card or tip always has a button that does what it says.
- **The card is two lines at most, with its button and a 44pt ×.** It takes the home screen's one spot for cards, and home makes room for it: on a map, people are framed clear of it, and it never covers a person, a control or the system's bars. On a screen too short for it, the card goes at the top of the home screen's list instead. A permission banner in the same spot wins.
- **The tag is the word New, never color alone.** A tab's dot says "new" to a screen reader in the tab's label.
- **A tip sits in the page, above the thing it's about**, so it covers nothing.
- **Checked like any screen** (`mobile-design.md`): larger text, foldables folded and unfolded, light and dark.

## Where it happens in our process

1. **Plan.** Each change a plan makes says which row of the table it is.
2. **PR.** A PR that changes what people get has a line in its body: `**How people hear about it:**` the pattern, the words, where it shows and when it ends, or "What's new page only". It adds its bullet to `BETA_UPDATE_NOTES.txt` as before.
3. **Design review.** The reviewer checks that line against the table and the rules above, and looks at the picture of the tag, tip, card or question with the screen it sits on. A new thing nobody would find, or a second thing asking for attention on one screen, is a finding.
4. **Version bump.** The PR that bumps the version writes the What's new entry and its first line, picks the one thing the card names, and takes out tags and tips that are over.
5. **New app.** An app has its What's new page, its card spot and its account row before its first release beyond our own testers (`new-app.md` "A mobile app").

## Each app today

| App | Card spot | What's new page | Quiet row for a "Not now" | Built? |
|---|---|---|---|---|
| **Waybi** | On the map, just above the people list | **Your account**, **What's new** | **Sharing** | The card and the page are being built ([#1918](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1918)). The tag, the tip and the question card aren't yet |
| **Angelia** (its own repo) | Uses a What's new pop-up on the feed | **Account**, **What's new** | None | Mostly: once per version per account, unseen versions combined, new accounts skipped. Its tips stay gone once closed but have no end date, and it has no **New** tag or question card |

The parts are built once and shared: the choosing logic in `packages/shared`, the card, tag and tip in `packages/native-ui`, and each app's words in its own `src/constants/`.

## Why these

- **Pop-ups on opening get closed, not read.** Nielsen Norman Group says never to show one before people get anything from the app, nor right after sign-in, and only one at a time; its good example is a small box in Gmail that shows after the person has started ([Popups][popups]). In its study of phone apps, people who read a tutorial did no better than people who skipped it: 91% against 94% ([Mobile tutorials][tutorials]).
- **Help works at the moment it's needed** ([Onboarding tutorials vs. contextual help][contextual]). Apple says the same of tips: short, only for someone who would gain from it, not once they've used the thing, about one a day, and inside the page first ([Offering help][tips], [TipKit][tipkit]).
- **"New" wears out.** GitLab's design system shows each one once per person, one to a page, for 30 to 90 days from when they first see it, and keeps pop-ups for rare, critical things ([Feature discovery][gitlab]).
- **Apps that share location tell the person being seen.** Google Maps emails someone, and notifies them, when a person they share with sets an alert about them ([Location Sharing notifications][maps]).

[review]: https://developer.apple.com/app-store/review/guidelines/
[play]: https://support.google.com/googleplay/android-developer/answer/10144311
[popups]: https://www.nngroup.com/articles/popups/
[tutorials]: https://www.nngroup.com/articles/mobile-tutorials/
[contextual]: https://www.nngroup.com/articles/onboarding-tutorials/
[tips]: https://developer.apple.com/design/human-interface-guidelines/offering-help
[tipkit]: https://developer.apple.com/documentation/tipkit/highlightingappfeatureswithtipkit
[gitlab]: https://design.gitlab.com/patterns/feature-discovery/
[maps]: https://support.google.com/maps/answer/11966807
