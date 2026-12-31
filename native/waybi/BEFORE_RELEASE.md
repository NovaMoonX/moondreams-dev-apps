# Waybi: before full release

Everything put off until Waybi goes public (past the private beta and the family test), in one place
(`docs/conventions/new-app.md` "Before full release"). A session that puts something off until launch adds a line
here in the same PR, with its link; the PR that does it removes the line. Each line says what it is, why it waits,
where it stands and who decides. Read this whole list before the first public release.

## To build

- **Take down a name or picture, or close an account, from a report** ([#1965](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1965)). Today closing an account after a report is done by hand in the Firebase console. Open, not built.
- **A block that can't be worked out from the raw data** ([#2027](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2027)). Blocked people see "Hidden" everywhere, but someone reading Waybi's data by hand could work out the block (they never get the spot). Nova, Dec 29: "Yes, that's fine" for the family test. Step 1 (a list per person of what they may see) is a draft PR, not tried on a phone; step 2 (only you read your own record in a circle) goes in once every phone reads the lists.
- **Our own map tiles** (`docs/waybi/map-tiles-launch-plan.md`, from [#1659](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1659)). The beta draws its map from OpenFreeMap, which is free but may stop without notice. Plan: Protomaps on Cloudflare R2 with a Worker, about $7 a month at 1,000 people a day. Needs Nova's Cloudflare account and a domain (his step).
- **A blocked phone with one-to-one shares** ([#1912](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1912)). On "Time for an update", **Take a break from all circles** ([#1930](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1930), merged) stops circles seeing the person, but one-to-one shares aren't paused once they exist ([#1900](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1900)).

- **Photos aren't checked before others see them.** Circle pictures and people's own photos show to their circles as soon as they're saved. Names have a small word check ([#1967](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1967)); pictures have none, only blocking and reporting. Apple's review rules for apps where people post content ask for a way to filter objectionable material, so App Store review may want pictures checked first. Not built.
- **Account deletion reads everyone's alert, check-in and day history records** ([#2033](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2033)), to clear the deleted person under people they no longer share with. Fine for the beta; the read grows with every person on Waybi, so it needs an index of who holds what before many people join.

## To decide (Nova)

- **Nobody with legal knowledge has read the rules people agree to** ([#1967](https://github.com/NovaMoonX/moondreams-dev-apps/pull/1967)). Nova said yes to them on Dec 28 knowing no lawyer had read them.

- **Several phones, and switching phones.** Nova, Dec 29: "before full release, we should fully consider the case of someone have multiple devices, switching devices, etc. We don't need to do it now." Where today's code touches it: which phone's spot counts as the latest; history points from two phones; notifications going to each phone; the power saving mark and the "already notified" mark, kept per phone; and what an old phone keeps doing after a switch. Also a late arrival notification ([#2004](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2004)): someone turns arrivals off on one phone while their other phone has no signal and still notes a visit, then turns them back on before that phone is online, all within 3 hours. Their circle could be notified about that visit. One fix, not built and not asked: our server keeps the time arrivals were turned on, one per person and circle, in the place it already keeps when Hidden or a break ended (`waybi/visitQuiet`, [#2023](https://github.com/NovaMoonX/moondreams-dev-apps/pull/2023)). Only our server could read it, the daily cleanup would remove it about 27 hours later at most, and it would go with the account. It needs Nova's yes and its own FAQ entry.
- **When should an update block entry?** Today every older version is blocked until it updates (Nova, Dec 25: "just block users as we do today"), and that stays for the beta and the family. Nova, Dec 29, for before global release: what if someone has no space left and doesn't need the update? Suggestion, not a decision: block only when an old version would be unsafe or no longer work with our server; otherwise show a card people can close; and even when blocked, people can still go Hidden or take a break (#1930 covers breaks from circles; #1912 the rest).
- **Public store listings.** iPhone family testing is on TestFlight for now (Nova, Dec 28: "we just go with test flight for now, since that's what people are familiar with. Because I do eventually plan to go public"). Going public means App Store review and Google Play's production track, with the listing text in `docs/waybi/store-listing.md` and every permission explained in both stores' forms.

## Dated, whatever the launch

- **iPhone builds on Xcode 27 and the iOS 27 SDK before April 2027** ([#2030](https://github.com/NovaMoonX/moondreams-dev-apps/issues/2030)): Apple refuses uploads built with older tools from then on.
