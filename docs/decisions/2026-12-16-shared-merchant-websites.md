# How Runway learns a shop's website for everyone

## The question

A bank charge Plaid sent no logo for (a Capital One or Citi charge, a bill, an annual fee) shows a letter, though the same shop shows its logo on someone else's charge or the person's own earlier one. Runway needs to know a shop's website site-wide, so its logo can be drawn by the site's logo service, without asking Plaid again, and without two companies that share a name (two "Delta"s) sharing a logo.

## What we considered

- **Store the logo image.** Rejected: logo.dev's free plan does not allow storing its CDN images, and self-hosting needs their paid API ([self-hosting](https://www.logo.dev/docs/platform/self-hosting.md)). Plaid's own `logo_url` is already kept; what is learned is only the website, and the image is looked up when shown.
- **Learn by name only.** Simple, and the list already keys on a normalised name, but a name shared by two companies gives both the first one's website. A first fix made such a name unclear for good, which one stray website then broke for every later reader.
- **Key by Plaid's entity id.** One company whatever it is called, so never wrong, but only charges Plaid recognised carry one, and an email names a shop by text. Kept as a second document per entity (`entity:<id>`), read first when the id is known.
- **Votes on a name (chosen, with the entity documents).** Each sync page adds one vote per website per name, compared by registrable domain; the top website wins with at least 2 votes and twice the runner-up's, else the name reads as unclear.

## What we chose

- Name documents keep up to five registrable websites as `domainVotes`; `domain` and `isDomainUnclear` are derived and written beside them. Entity documents never vote.
- An unclear name gives no website, and no logo when rivals share it; the entity document keeps both.
- A synced charge missing a logo or website is filled from the list in one batched read per page.

## Why

- A stray or shared website recovers on its own as later syncs add votes, so no one has to repair a document by hand; a permanent flag could never recover.
- Registrable domains stop `help.netflix.com` and `netflix.com` from being read as two companies.
- The list holds a name, a website and a category, never a person, so sharing it across plans leaks nothing about who spent where.

## How it is held

- `src/apps/runway/TECHNICAL.md` "The shared merchant list" and `functions/README.md` (`syncRunwayAccounts`, `fillRunwayEmailPurchases`).
- `npm run check:runway-email` (`scripts/checks/runwayMerchantNames.ts`): votes, recovery, registrable domains, no logo by an unclear name, the entity read.

## When to revisit

- If logo.dev (or another service) allows storing its images or offers an affordable hosted copy, a stored logo could replace the lookup.
- If two companies with one name and one website's subdomain (a marketplace's shops) read as one, the registrable rule needs a list of hosting domains.
- If name documents write too often, raise the vote that a clear winner needs before it stops writing.

## Changes

- 2026-12-16: written with the votes; replaces the first design, where two websites under a name made it unclear for good.
