import type { RootState } from '@/store';
import { formatCentsShort } from '@/utils/moneyUtils';
import { LIGHT_PAY_WORDS } from '@apps/runway/constants';
import {
  buildRecords,
  type BuildRecordsInput,
} from '@apps/runway/engine/confirm';
import {
  getCorrectionId,
  type EffectiveSplit,
} from '@apps/runway/engine/correct';
import { getCoveredCents } from '@apps/runway/engine/billCover';
import {
  selectBalances,
  selectBillCover,
} from '@apps/runway/store/selectors/billCoverSelectors';
import type {
  Cents,
  CorrectionSealed,
  DateOnly,
  OpenDay,
  OpenRecord,
} from '@apps/runway/types';

export interface SavedDay {
  dayId: string;
  day: { on: DateOnly; payLineId: string; sourceId: string | null };
  arrivedOn: DateOnly;
}

export interface SavedPreview {
  freeAfterCents: Cents;
  held: { billId: string; name: string; cents: Cents }[];
}

const withRecord = (state: RootState, record: OpenRecord): RootState => ({
  ...state,
  runway: { ...state.runway, records: [...state.runway.records, record] },
});

/** The store as it will read once the pay is confirmed; nothing is written. */
export const stateWithConfirmed = (
  state: RootState,
  input: BuildRecordsInput & SavedDay,
): RootState => {
  const { confirmed } = buildRecords(input);
  const existing = state.runway.days.find((day) => day.id === input.dayId);
  const day: OpenDay = {
    override: {
      pairings: null,
      holdResolutions: {},
      payloads: {},
      billCents: {},
      horizonCents: null,
    },
    moveNotes: {},
    handDoneLineIds: [],
    handUndoneLineIds: [],
    doneLineIds: [],
    ...existing,
    id: input.dayId,
    payLineId: input.day.payLineId,
    sourceId: input.day.sourceId,
    expectedOn: input.day.on,
    arrivedOn: input.arrivedOn,
    confirmedAt: Number.MAX_SAFE_INTEGER,
    status: 'confirmed',
  };
  return withRecord(
    {
      ...state,
      runway: {
        ...state.runway,
        days: [
          ...state.runway.days.filter((entry) => entry.id !== day.id),
          day,
        ],
      },
    },
    {
      id: `${input.dayId}_confirmed`,
      dayId: input.dayId,
      kind: 'confirmed',
      createdAt: Number.MAX_SAFE_INTEGER,
      payload: confirmed,
    } as OpenRecord,
  );
};

export const getNewlyHeld = (before: RootState, after: RootState) => {
  const cover = selectBillCover(before);
  return selectBillCover(after).payments.flatMap((payment) => {
    const cents =
      payment.coveredCents -
      getCoveredCents(cover, payment.billId, payment.dueOn);
    return cents > 0
      ? [{ billId: payment.billId, name: payment.name, cents }]
      : [];
  });
};

const readSaved = (before: RootState, after: RootState): SavedPreview => ({
  held: getNewlyHeld(before, after),
  freeAfterCents: selectBalances(after).freeToSpendCents,
});

/** The sentences for what Free to Spend holds: one for bills given less here, one for the rest. */
export const describeHeld = (
  held: SavedPreview['held'],
  givenLess: ReadonlySet<string>,
  isHidden: boolean,
): string[] =>
  (
    [
      [held.filter((entry) => givenLess.has(entry.billId)), 'freeGives'],
      [held.filter((entry) => !givenLess.has(entry.billId)), 'freeAlso'],
    ] as const
  ).flatMap(([entries, words]) =>
    entries.length === 0
      ? []
      : [
          LIGHT_PAY_WORDS[words](
            entries.map((entry) => entry.name),
            isHidden
              ? null
              : formatCentsShort(
                  entries.reduce((sum, entry) => sum + entry.cents, 0),
                ),
          ),
        ],
  );

export const previewConfirm = (
  state: RootState,
  input: BuildRecordsInput & SavedDay,
) => readSaved(state, stateWithConfirmed(state, input));

export const previewCorrection = (
  state: RootState,
  base: EffectiveSplit,
  payload: CorrectionSealed,
) =>
  readSaved(
    state,
    withRecord(state, {
      id: getCorrectionId(base.recordId),
      dayId: base.dayId,
      kind: 'correction',
      createdAt: Number.MAX_SAFE_INTEGER,
      supersedesId: base.recordId,
      payload,
    } as OpenRecord),
  );
