import { createHash } from 'node:crypto';

// A hand-kept twin of `scripts/ownerInbox/inbox.ts` (`toItemKey`, `isForOwner`, `withoutQuoted`) and
// `scripts/ownerInbox/ownerReview.ts` (`toAnswerId`, `listOwnerLines`); `check:owner-review` fails when they disagree.

/** An owner line's identity across rewrites: its words without the box, the tags or the owner's note, in lower case. */
export const toItemKey = (line: string) =>
  line
    .replace(/^\s*[-*]\s+(\[[ xX]\]\s+)?/, '')
    .replace(/\s*\(who:[^)]*\)/gi, '')
    .replace(/\s*\(pick any\)/i, '')
    .replace(/\s*\(to do\)/i, '')
    .replace(/\s*\(owner:[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!]+$/, '')
    .toLowerCase();

export const isForOwner = (line: string) =>
  (line.match(/\(who:([^)]*)\)/i)?.[1] ?? '')
    .split(/[,/]/)
    .some((who) => who.trim().toLowerCase() === 'owner');

/** An answer's id: a hash of the item's key, so what the public read returns carries no words. */
export const toAnswerId = (key: string) =>
  createHash('sha256').update(key).digest('hex').slice(0, 32);

const withoutQuoted = (text: string) => {
  const blanked = text.replace(/<!--[\s\S]*?-->/g, (comment) =>
    comment.replace(/[^\n]/g, ''),
  );
  return blanked
    .split(/\r?\n/)
    .reduce<{ kept: string[]; isFenced: boolean }>(
      (acc, line) => {
        const isFence = /^\s*(```|~~~)/.test(line);
        const isQuoted = acc.isFenced || isFence;
        return {
          kept: [...acc.kept, isQuoted ? '' : line],
          isFenced: isFence ? !acc.isFenced : acc.isFenced,
        };
      },
      { kept: [], isFenced: false },
    )
    .kept.join('\n');
};

/** The keys of every list line tagged `(who: owner)` in a status comment or PR body, ticked or not, once each. */
export const listOwnerKeys = (...texts: (string | null)[]) =>
  Array.from(
    new Set(
      texts.flatMap((text) =>
        withoutQuoted(text ?? '')
          .split(/\r?\n/)
          .filter((line) => /^\s*[-*]\s+/.test(line) && isForOwner(line))
          .map(toItemKey)
          .filter((key) => key !== ''),
      ),
    ),
  );
