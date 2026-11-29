import { getVersionStretches, isSameValue } from '@apps/runway/engine/resolve';
import {
  saveDayOverride,
  type DayRef,
} from '@apps/runway/store/actions/dayActions';
import { changeItem } from '@apps/runway/store/actions/itemActions';
import type {
  EnvelopeSealed,
  EnvelopeVersion,
  FundingRule,
  GoalSealed,
  GoalVersion,
  PriorityExtra,
  RunwayEncryption,
} from '@apps/runway/types';

type ShareVersion = EnvelopeVersion | GoalVersion;
type SharePayload = EnvelopeSealed | GoalSealed;

/** An envelope's or goal's own figure for one income day is not what the action being taken back set. */
export class DayPayloadChanged extends Error {
  constructor() {
    super('This pay was changed again since, so nothing was taken back.');
  }
}

/** Its pays were changed again since the action being taken back wrote them. */
export class EveryPayChanged extends Error {
  constructor() {
    super('Its pays were changed again since, so nothing was taken back.');
  }
}

/** The rule asking `cents` on every income day it counts, keeping the pay and source it comes from. */
export const getEveryPayFunding = (
  funding: FundingRule,
  cents: number,
): FundingRule => ({
  ...funding,
  amount: { kind: 'exact', cents },
  cadence: { kind: 'everyIncomeDay' },
});

/** The item's payload asking `cents` on every income day, with no extras. */
export const withEveryPayFigure = <P extends SharePayload>(
  payload: P,
  cents: number,
): P => ({
  ...payload,
  funding: getEveryPayFunding(payload.funding, cents),
  extras: null,
});

/** An item's payload for one income day alone: the day's figure is the whole of what it asks, and only on that day. */
export const withDayFigure = <P extends SharePayload>(
  payload: P,
  cents: number,
  dayKey: string,
): P => ({
  ...payload,
  funding: {
    ...payload.funding,
    amount: { kind: 'exact', cents },
    cadence: { kind: 'chosen', dayKeys: [dayKey] },
  },
  extras: null,
});

/** Sets the envelope's or goal's own payload for one income day (`null` takes it back), keeping the day's other choices; `expect` makes it refuse when the day's payload is no longer what an Undo is taking back. */
export function saveDayPayload(
  uid: string,
  encryption: RunwayEncryption,
  day: DayRef,
  itemId: string,
  payload: SharePayload | null,
  log?: { summary: string },
  expect?: { was: SharePayload | undefined },
): Promise<void> {
  return saveDayOverride(
    uid,
    encryption,
    day,
    (current) => {
      if (expect && !isSameValue(current.payloads[itemId], expect.was)) {
        throw new DayPayloadChanged();
      }
      return {
        ...current,
        payloads:
          payload === null
            ? Object.fromEntries(
                Object.entries(current.payloads).filter(
                  ([id]) => id !== itemId,
                ),
              )
            : { ...current.payloads, [itemId]: payload },
      };
    },
    log ? { itemId, summary: log.summary, note: null } : undefined,
  );
}

/** What each stretch from today on asked before a write, by the day the stretch starts. */
export type EveryPayBefore = {
  effectiveFrom: number;
  funding: FundingRule;
  extras: PriorityExtra[] | null;
}[];

const getStretches = (
  versions: readonly ShareVersion[],
  itemId: string,
  today: number,
) => getVersionStretches<ShareVersion, SharePayload>(versions, itemId, today);

const isSaving = (payload: SharePayload) =>
  payload.funding.cadence.kind !== 'none';

/** Makes the item ask `cents` on every income day from today on, in every stretch it already has so later versions and their ends are kept; a stretch that puts nothing in stays so. Returns what each stretch said before, or null when nothing needed writing. */
export async function writeEveryPay(
  uid: string,
  encryption: RunwayEncryption,
  input: {
    itemId: string;
    kind: 'envelope' | 'goal';
    versions: readonly ShareVersion[];
    today: number;
    cents: number;
    summary: string;
  },
): Promise<EveryPayBefore | null> {
  const stretches = getStretches(input.versions, input.itemId, input.today);
  const next = stretches.map((stretch) => ({
    ...stretch,
    payload: isSaving(stretch.payload)
      ? withEveryPayFigure(stretch.payload, input.cents)
      : stretch.payload,
  }));
  if (
    stretches.length === 0 ||
    next.every((stretch, index) =>
      isSameValue(stretch.payload, stretches[index].payload),
    )
  ) {
    return null;
  }
  await changeItem(uid, encryption, {
    itemId: input.itemId,
    kind: input.kind,
    payload: next[0].payload,
    summary: input.summary,
    note: null,
    effectiveFrom: input.today,
    stretches: next,
  });
  return stretches.map((stretch) => ({
    effectiveFrom: stretch.effectiveFrom,
    funding: stretch.payload.funding,
    extras: stretch.payload.extras ?? null,
  }));
}

/** Takes back what `writeEveryPay` wrote, reading the item as it is now and restoring each stretch's own earlier funding and extras; refuses when a stretch it wrote was changed again since. */
export async function revertEveryPay(
  uid: string,
  encryption: RunwayEncryption,
  input: {
    itemId: string;
    kind: 'envelope' | 'goal';
    versions: readonly ShareVersion[];
    today: number;
    cents: number;
    back: EveryPayBefore;
    summary: string;
  },
): Promise<void> {
  const stretches = getStretches(input.versions, input.itemId, input.today);
  if (stretches.length === 0 || input.back.length === 0) {
    throw new EveryPayChanged();
  }
  const backFor = (from: number) =>
    [...input.back]
      .filter((entry) => entry.effectiveFrom <= from)
      .sort((a, b) => b.effectiveFrom - a.effectiveFrom)[0] ?? input.back[0];
  const restored = stretches.map((stretch) => {
    const was = backFor(stretch.effectiveFrom);
    if (was.funding.cadence.kind === 'none') return stretch;
    const isWritten =
      isSameValue(
        stretch.payload.funding,
        getEveryPayFunding(was.funding, input.cents),
      ) && isSameValue(stretch.payload.extras ?? null, null);
    if (!isWritten) throw new EveryPayChanged();
    return {
      ...stretch,
      payload: {
        ...stretch.payload,
        funding: was.funding,
        extras: was.extras,
      },
    };
  });
  await changeItem(uid, encryption, {
    itemId: input.itemId,
    kind: input.kind,
    payload: restored[0].payload,
    summary: input.summary,
    note: null,
    effectiveFrom: input.today,
    stretches: restored,
  });
}
