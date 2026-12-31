# How things work

One list of every guide in this repo. Each guide explains one part from end to end in plain words, as it works today. How they're written and kept current: [conventions/guides.md](conventions/guides.md).

**Checked** means a pull request that changes that part has to update its guide or say why it's still right. The others are good pages from before the check. Each joins it when its **The code** section is added.

## Every app

- [How voice works](voice.md): how does an app hear me and talk back, and what does it cost? **Checked**
- [What the site costs to run](cost-efficiency.md): where does the money go, and what brought it down?

## Waybi

Coming, in this order. Each moves up into a list here once it's written.

1. How problem reports work: what happens after someone reports a problem, and what can I do myself? Written in [#2095](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2095).
2. How sharing works: who sees me, at which level, and what do a break and Hidden change?
3. How location tracking works: when does the phone look, and what does it keep and send? Drafted in [#1730](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1730).
4. How Live works: how does someone go Live, how fast is it, and what stops it?
5. How day history works: what is kept of my day, and who can see it? Comes with the feature.
6. How places and their notifications work: who is notified when someone arrives or leaves?
7. How blocking, removing and reporting someone work: what does each person see, and what does the owner do?
8. How accounts work: signing in, one account per person, and what deleting one removes.
9. How an update reaches phones: from a merged change to the stores, and when old versions are stopped.
10. How check-ins work: what happens when I ask someone to check in, and what can never happen without them?
11. How circles and invites work: who can invite, join and leave, and what goes with them?

### Waybi pages for one job

These are steps and reference, not guides.

- [Permissions and store forms](waybi/permissions.md): what does the app ask for, and what did we tell the stores?
- [What wins when things overlap on the map](waybi/map-overlaps.md): which pin or label is drawn on top?
- [Sorting problem reports](waybi/report-sorting.md): what a session does each morning.
- [Release check list](waybi/release-checklist.md): what is tried before an update goes out?
- [Battery and freshness runs](waybi/tracking-results.md): what did the real-phone tests show?
- [Push messages: setup](waybi/push-setup.md): the one-time steps, and how a message is sent.
- [Decisions](waybi/decisions.md): what has the owner agreed to?

## Runway

- [An email you forward](../src/apps/runway/how-it-works/email.md): what did Runway do with my email, and why? **Checked**
- [Paychecks](../src/apps/runway/how-it-works/paychecks.md): where did this pay's money go?
- [Free to Spend](../src/apps/runway/how-it-works/free-to-spend.md): why is this the number?
- [Bills getting paid](../src/apps/runway/how-it-works/bills-getting-paid.md): why does this bill say paid, or not?
- [Moves between accounts](../src/apps/runway/how-it-works/moves-between-accounts.md): why is this still on Account moves?

Designed, not built yet: [Home's cards](../src/apps/runway/how-it-works/home-cards.md), [payday in three steps](../src/apps/runway/how-it-works/payday-steps.md) and [setting the amounts](../src/apps/runway/how-it-works/setting-the-amounts.md).

## Pinch

- [How a recipe gets its keeping details](../src/apps/pinch/how-it-works/keeping-details.md): who fills in how long it keeps, and what can I change? **Checked**

## A-List

- [The openings notification](../src/apps/a-list/how-it-works/openings-notification.md): why did I get this, and why didn't I? **Checked**

## No guide yet

Helm, Waypoint, Going Once, 9 Lives and Worth the Wait. Each gets its guides when it's next worked on. Until then, their `PRODUCT.md` and `TECHNICAL.md` in `src/apps/` say how they work.

## Why things are the way they are

[Decision records](decisions/README.md) keep what was weighed, what was chosen and when to look again.
