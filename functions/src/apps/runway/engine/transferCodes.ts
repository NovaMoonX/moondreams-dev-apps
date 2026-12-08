// Generated from src/apps/runway/engine/transferCodes.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;

const hashText = (text: string) =>
  Array.from(text).reduce(
    (hash, char) => Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0,
    2166136261,
  );

/** The short code ("RW-K7P2") a bank transfer's memo carries to say which hop of which pay it is; worked out from the three ids, so it is the same on every device and nothing is stored. */
export function getTransferCode(
  dayKey: string,
  fromAccountId: string | null,
  toAccountId: string,
): string {
  const chars = Array.from({ length: CODE_LENGTH }).reduce<{
    rest: number;
    text: string;
  }>(
    ({ rest, text }) => ({
      rest: Math.floor(rest / ALPHABET.length),
      text: text + ALPHABET[rest % ALPHABET.length],
    }),
    {
      rest: hashText([dayKey, fromAccountId ?? '', toAccountId].join('|')),
      text: '',
    },
  );
  return `RW-${chars.text}`;
}

const CODE_PATTERN = new RegExp(
  `(?<![A-Z0-9])RW[-\\s]?([${ALPHABET}]{${CODE_LENGTH}})(?![A-Z0-9])`,
  'gi',
);

/** The transfer codes found in free text, upper-cased with their dash, each once, whatever the case or whether the bank kept the dash or wrote a space. */
export const findCodesIn = (text: string): string[] =>
  Array.from(
    new Set(
      Array.from(text.matchAll(CODE_PATTERN), (found) =>
        `RW-${found[1]}`.toUpperCase(),
      ),
    ),
  );
