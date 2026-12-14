# Runway's Google Wallet card

## The question

The owner wants to check Free to Spend and their pinned envelopes before a purchase without opening Runway ("before I make a purchase, before I get some gas"), Android first. Runway seals every amount and name with a server-held key, hides amounts until the person taps the eye, and sends pushes with fixed words only. Any card outside the app breaks at least one of those.

## What we considered

- **A home-screen widget.** Runway is a web app with no Android package, so it has no widget. Rejected: it would need a native app.
- **A Google Wallet Generic pass showing amounts and envelope names (chosen).** It sits in an app the person already opens, updates from the server, and can link back into Runway. The cost: Google keeps a plain copy of whatever the card shows, and anyone who opens the Wallet sees it.
- **A Wallet pass showing words in place of amounts** ("Plenty", "Getting low"). This keeps the privacy promise, but it doesn't answer "can I afford this?". Rejected by the owner.
- **A Wallet pass that is only a door into Runway.** Rejected: it gives up most of what was asked for.

## What we chose

- The card is off until the person turns it on in Settings. The settings view lists what Google keeps (amounts and envelope names) and what it never keeps (bank, stores, account numbers, notes).
- **Front:** Free to Spend as the header, the pinned envelopes only (up to four, as two rows of two that reflow for fewer), and a footer line with the update time and "Pin envelopes in Runway to change what's shown here". At Track and Link, a line above the footer reads "3 new purchases".
- **Back:** one picture, drawn by the server: four sections, each a title with its total (Cards shows what they owe) over rows with the name on the left and the amount right-aligned in a column. Cards lists only the cards Needs you lists (Track and Link), with a note under each for its due day; All money is one total across accounts; Other envelopes lists over first, $0 ones on one line; Next money in shows the next income. Until the first picture exists the back is the same four sections as text, amount-first lines under a heading. One link, Open Runway; everything that needs the person is on Home.
- **New purchases** are those that arrived after the person last landed on Spend (`spendSeenAt`). Flipping the card over doesn't count as seeing them.
- **Updates:** the server's figures run (`reworkPlan`) builds the card from the same figures Home shows and patches the object only when it changed. A change to `walletCardAt`, or to `spendSeenAt` while the card is on, starts that run.
- **Turning it off or deleting the plan** blanks the object and sets it `INACTIVE`, because Google offers no delete.
- **Code layout:** an app-free client lives in `functions/src/googleWallet/`, with one secret, `GOOGLE_WALLET_CONFIG` (`{issuerId, clientEmail, privateKey}`). The Runway builder is a pure function in `functions/src/apps/runway/wallet/`.

## Why

- The owner chose amounts on the card (option A) and accepted that Google sees them.
- Google's template allows one, two or three items per row and "we recommend to use at most two elements" for rows. Two rows of two fit Runway's four Home pins. "Items that are empty are hidden", so one class serves every count. ([Generic pass template](https://developers.google.com/wallet/generic/resources/template))
- "The safe length of an encoded JWT is 1800 characters". So the object is inserted through the REST API first, and the save link carries only its id. ([Add to Google Wallet](https://developers.google.com/wallet/generic/web), [existing classes and objects](https://developers.google.com/wallet/tickets/boarding-passes/use-cases/save-multiple-passes))
- "Currently, you cannot delete classes or objects from Google Wallet." So turning the card off blanks it instead. ([FAQ](https://developers.google.com/wallet/generic/resources/faq))
- "Developer authored push notifications are not currently supported by Google Wallet." So "new purchases" is a line on the card, not an alert. ([FAQ](https://developers.google.com/wallet/generic/resources/faq))
- In Demo Mode, passes reach only the issuer's admins, developers and test accounts, and carry "[TEST ONLY]" until publishing access is granted. ([Request publishing access](https://developers.google.com/wallet/generic/test-and-go-live/request-publishing-access))

## How it is held

- `docs/conventions/security-privacy.md`: "Sealed figures copied to an outside service are the owner's call".
- `docs/conventions/design-ux.md`: "A layout drawn on an outside product's screen…".
- `scripts/checks/runwayRework.ts`: covers which plan fields start a run.

## When to revisit

- When the card has been seen on a real phone. Whether the barcode section's top and bottom lines draw on a pass with no barcode is not stated in Google's docs.
- If Google adds delete or notifications to Generic passes.
- When an iPhone version is wanted. Apple Wallet needs a signed `.pkpass` and its own update web service.
- If publishing access is requested, so people beyond the test accounts can save the card. Google's brand rules for the official "Add to Google Wallet" button apply then.

## Changes

- 2026-12-08: first version.
- 2026-12-08: the front gained one "needs you" line (the bills Home lists to pay and the cards it warns about) and the back one link per item, opening Runway on that bill or card. It shares the one text module with new purchases, so the class stays `runway_card_v1`.
- 2026-12-14: the back became cards, all money, other envelopes and next income, each heading with its total and amount-first lines, and its links became one, Open Runway (the per-item `need1` and Recent purchases links were removed). The owner's aim: the card holds what the person would otherwise open Runway to check, with one way in. Passes saved earlier drop the old links at their next update.
- 2026-12-14: the back became a server-drawn picture. Google's back offers rows only (each section is a heading over a plain text block), so amounts could not line up; a generic pass's back can show one image module at full width. The owner chose the picture. The text sections stay as the fallback until the first picture exists, and whenever drawing fails (a failure clears the older picture, so the back never shows figures that are no longer true). The picture is a PNG kept in Storage at an unguessable download address (the path is closed to clients; Google fetches the address with its token), and the last two are kept since Google may still be fetching the previous one. The class template changed (it lists the image first), which the class check patches onto the shared class.
