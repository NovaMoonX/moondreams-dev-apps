import {
  readSpokenAnswer,
  type SpokenQuestion,
} from '@/lib/speech/readSpokenAnswer';

export interface AskedAmount {
  cents: number | null;
  /** Something like an amount is there, and it could be read more than one way. */
  isUnclear: boolean;
}

const MONEY: SpokenQuestion = {
  shape: 'number',
  options: [],
  noneOptionId: null,
  allowsSomethingElse: false,
  number: { min: null, max: null, isMoney: true },
  dateMode: null,
};

const NUMBER_WORD =
  'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand';

const WORD_RUN = new RegExp(
  `\\b(?:(?:a|an)[ -](?=hundred|thousand))?(?:${NUMBER_WORD})(?:[ -](?:and[ -])?(?:${NUMBER_WORD}))*\\b(?=(\\s?(?:grand|k|dollars|bucks)\\b)?)`,
  'g',
);

/** Number words written as digits, where a scale or a unit shows they are money. */
const toDigits = (text: string) =>
  text.replace(WORD_RUN, (run: string, unit: string | undefined) => {
    if (unit === undefined && !/hundred|thousand/.test(run)) return run;
    const read = readSpokenAnswer(MONEY, run);
    return read?.kind === 'answer' && read.value.shape === 'number'
      ? String(read.value.value / 100)
      : run;
  });

const VAGUE =
  /\b(couple|few|several)\s+(of\s+)?(hundred|thousand|grand|bucks|dollars|k)\b|\b(hundreds|thousands)\b/;

const RECURRING =
  /\b(per|monthly|weekly|yearly|a (month|week|year)|each|every)\b/;

const FOUND =
  /(\$\s?)?(?<![a-z\d.,])(-?\d[\d.,]*)(\s?(?:k|grand|thousand|m|mil|million)\b)?(\s?(?:dollars|bucks)\b)?(st|nd|rd|th)?/g;

const LEADS_IN =
  /(^|\b(afford|spend|buy|buying|purchase|get|for|of|about|around|roughly|is|on|cost|costs|at))\s*$/;
const TRAILS_OFF =
  /^\s*($|[?!.,]|(dollars|bucks|on|for|today|tonight|now|right|this|next|at|in|please|or|and|thing)\b)/;

const PLAIN = /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;
const SCALED = /^\d+(\.\d{1,3})?$/;

const NONE: AskedAmount = { cents: null, isUnclear: false };
const UNCLEAR: AskedAmount = { cents: null, isUnclear: true };

/** The one amount a typed question names; it asks instead of guessing when there are two, or one that is oddly written. */
export function readAskedAmount(typed: string): AskedAmount {
  const lower = typed.toLowerCase().replace(/[’']/g, '');
  if (VAGUE.test(lower)) return UNCLEAR;
  const text = toDigits(lower);
  const found = [...text.matchAll(FOUND)].filter((match) => !match[5]);
  const [first, second] = found;
  if (!first) return NONE;
  if (second) return UNCLEAR;
  const [whole, dollar, raw, scale = '', unit] = first;
  const number = raw.replace(/[.,]+$/, '');
  const isMarked = Boolean(dollar ?? unit) || scale !== '';
  const before = text.slice(0, first.index);
  const after = text.slice(first.index + whole.length);
  if (!isMarked && !LEADS_IN.test(before)) return NONE;
  if (!isMarked && !TRAILS_OFF.test(after)) return UNCLEAR;
  if (RECURRING.test(text) || /-\s?\$?$/.test(before)) return UNCLEAR;
  const isThousands = /^\s?(k|grand|thousand)$/.test(scale);
  if (scale !== '' && !isThousands) return UNCLEAR;
  if (!(isThousands ? SCALED : PLAIN).test(number)) return UNCLEAR;
  const value = Number(number.replaceAll(',', '')) * (isThousands ? 1000 : 1);
  return { cents: Math.round(value * 100), isUnclear: false };
}
