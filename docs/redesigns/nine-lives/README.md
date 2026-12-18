# Nine Lives redesign reference

The plan for rethinking Nine Lives: it becomes the cat folder that sorts itself. It helps when something comes up (a vet visit, a new food, a cat who needs watching, an emergency) and never asks for daily admin. Nothing here is built yet unless its issue is merged. The app's own docs stay in `src/apps/nine-lives/`.

The work is the [Rethink 9 Lives milestone](https://github.com/NovaMoonX/moondreams-dev-apps/milestone/1), issues [#1542](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1542) to [#1564](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1564), in build order.

## The walkthrough is the design reference

[`walkthrough.html`](walkthrough.html) is a tappable, phone-first prototype of the redesigned app. It is the owner's approved reference for screens, copy, layout and flows. Before working on any issue in the milestone, read the journeys and screens that issue lists below, and build what they show unless the issue says otherwise. Where the issue and the walkthrough disagree, the issue wins and the walkthrough is the one to fix.

- **To see it:** open the file in a browser. A purple guide bar at the top says what to tap next; tapping the bar opens a drawer with every journey, its steps, a "When it's used" filter, a coverage map (each feature and the journeys that use it) and a list of every screen.
- **To open one journey:** add its id to the address, for example `walkthrough.html#watching`.
- **To read it without a browser:** everything is in the one file's script. `S` holds every screen (its `name` and the HTML it draws), `J` holds every journey and its steps (each step's `say` is the guide line and `tap` the control it waits for), `FEAT` is the coverage map, `REMOVED` and `LATER` list what is gone or postponed, and `CATS`, `PEOPLE`, `CLIN` and `VOICE` hold the sample data.

The people, cats, clinics, numbers and records in it are made up.

## Which journeys and screens each issue builds

| Issue | Journeys (`#id`) | Screens (`S` keys) |
|---|---|---|
| [#1542](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1542) Docs | all of them; the coverage map for the feature list | all |
| [#1543](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1543) Remove what's going | none; see "Removed on purpose" in the coverage map | — |
| [#1544](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1544) One cat picker | `who-did-that`, `after-the-vet`, `somethings-off` | `draft`, `say`, `off` |
| [#1545](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1545) Home becomes Today | `snap-first`, `emergency` | `home` |
| [#1546](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1546) Snap-and-go capture | `after-the-vet`, `snap-first`, `unreadable` | `capture`, `capfor`, `unread` |
| [#1547](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1547) Draft in place | `after-the-vet`, `unreadable` | `draft`, `source`, `unread` |
| [#1548](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1548) Voice everywhere | `say-it`, `somethings-off`, `watching` | `say`, the voice panel |
| [#1549](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1549) Something's off and household events | `somethings-off`, `who-did-that` | `off`, `hhtl` |
| [#1550](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1550) Watch mode | `watching` | `watchon`, `checkin`, `cat` (Pepper's day) |
| [#1551](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1551) Care card | `pumpkin-day`, `moving-in` | `care` |
| [#1552](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1552) Medicine doses | `dose-due` | `dose`, `twice` |
| [#1553](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1553) Food and litter trials | `new-food` | `trials`, `trialnew`, `trialci`, `verdict` |
| [#1554](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1554) Combining households | `moving-in` | `hhs`, `hhtheo`, `move` |
| [#1555](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1555) Household timeline | `who-did-that` | `hhtl` |
| [#1556](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1556) Clinics | `find-clinics` | `clinics`, `clinic` |
| [#1557](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1557) Before the checkup | `before-checkup`, `who-did-that` | `prep`, `share`, `vsinfo` |
| [#1558](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1558) Emergency card and flyer | `emergency` | `emerg`, `flyer` |
| [#1559](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1559) Reminders | `chip-check` | `remind`, `chip` |
| [#1560](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1560) Routines from the profile | `routines` | `routines` |
| [#1561](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1561) Weigh-in | `weigh-in` | `weigh` |
| [#1562](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1562) Insurance claim packet | `claim` | `claim` |
| [#1563](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1563) Automatic feeder (Beyond) | `pumpkin-day` | `care` (Automatic feeder section) |
| [#1564](https://github.com/NovaMoonX/moondreams-dev-apps/issues/1564) Sitter link (Beyond) | `sitter` | `sitter`, `priya` |

## Keeping it current

When a merged issue changes how a screen looks or works, update `walkthrough.html` in the same PR, so the next issue starts from the truth. Once the whole milestone has shipped, the app itself is the reference and this folder can go.
