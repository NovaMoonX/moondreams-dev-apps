import type { CreateIncomeInput } from '@apps/runway/store/actions/itemActions';
import type {
  BillSealed,
  EnvelopeSealed,
  GoalSealed,
} from '@apps/runway/types';

export const START_DRAFT_KEY = 'runway:signed-out-draft';
export const START_DRAFT_DAYS = 7;
/** Bumped when the shape of a stored draft changes; a draft of another version is dropped. */
export const START_DRAFT_VERSION = 1;
const DAY_MS = 86_400_000;

export const START_STEPS = [
  'income',
  'bills',
  'envelopes',
  'goals',
  'stand',
  'done',
] as const;
export type StartStep = (typeof START_STEPS)[number];

export interface DraftEntry<T> {
  id: string;
  value: T;
  /** What a bill or envelope is for, by name; the group is made when the draft is added to a plan. */
  forName?: string | null;
  /** The emoji for the group made from forName; an existing group keeps its own. */
  forEmoji?: string | null;
}

export type DraftKind = 'incomes' | 'bills' | 'envelopes' | 'goals';

/** What a person entered in the old Starting out before signing in; still read into the setup's answers. */
export interface StartDraft {
  version: number;
  savedAt: number;
  step: StartStep;
  incomes: DraftEntry<CreateIncomeInput>[];
  bills: DraftEntry<BillSealed>[];
  envelopes: DraftEntry<EnvelopeSealed>[];
  goals: DraftEntry<GoalSealed>[];
}

export const EMPTY_START_DRAFT: StartDraft = {
  version: START_DRAFT_VERSION,
  savedAt: 0,
  step: 'income',
  incomes: [],
  bills: [],
  envelopes: [],
  goals: [],
};

const isEntry = (value: unknown) =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as DraftEntry<unknown>).id === 'string' &&
  typeof (value as DraftEntry<unknown>).value === 'object' &&
  (value as DraftEntry<unknown>).value !== null;

const asList = (value: unknown): DraftEntry<never>[] | null => {
  if (value === undefined) return [];
  return Array.isArray(value) && value.every(isEntry) ? value : null;
};

/** The draft a stored string holds, or null when it is missing, unreadable or older than a week. */
export const parseStartDraft = (
  raw: string | null,
  now: number,
): StartDraft | null => {
  if (raw === null) return null;
  try {
    const data = JSON.parse(raw) as Partial<StartDraft>;
    if (data.version !== START_DRAFT_VERSION) return null;
    if (typeof data.savedAt !== 'number') return null;
    if (now - data.savedAt > START_DRAFT_DAYS * DAY_MS) return null;
    const incomes = asList(data.incomes);
    const bills = asList(data.bills);
    const envelopes = asList(data.envelopes);
    const goals = asList(data.goals);
    if (!incomes || !bills || !envelopes || !goals) return null;
    const draft: StartDraft = {
      version: START_DRAFT_VERSION,
      savedAt: data.savedAt,
      step: START_STEPS.find((step) => step === data.step) ?? 'income',
      incomes,
      bills,
      envelopes,
      goals,
    };
    return draft;
  } catch {
    return null;
  }
};

export const countDraft = (draft: StartDraft | null) =>
  draft === null
    ? 0
    : draft.incomes.length +
      draft.bills.length +
      draft.envelopes.length +
      draft.goals.length;

export const clearStartDraft = () => {
  try {
    window.localStorage.removeItem(START_DRAFT_KEY);
  } catch {
    // Nothing stored to clear.
  }
};
