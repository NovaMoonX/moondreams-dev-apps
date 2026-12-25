import type { RootState } from '@/store';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import {
  buildComingDays,
  getDayPairingMap,
  withDayPairings,
  getOneTimePayLineIds,
  getPairedByBill,
} from '@apps/runway/engine/comingDays';
import { START_DAY_KEY } from '@apps/runway/engine/engineConstants';
import {
  planOverrideCarry,
  type OverrideCarry,
} from '@apps/runway/engine/moved';
import { type BillProgressInput } from '@apps/runway/engine/progress';
import {
  compareDrafts,
  WHAT_IF_VERSION_ID,
  layerVersion,
  type DayEffect,
} from '@apps/runway/engine/whatIf';
import { MAX_PREVIEW_DAYS, LOOKAHEAD_MONTHS } from '@apps/runway/constants';
import { getHorizonExtraLineId } from '@apps/runway/engine/parts';
import { addUtcMonths, payLineIdOfDayKey } from '@apps/runway/engine/dates';
import {
  getFixedByBill,
  withFundedBy,
  previewBillShare,
  type BillShareEffect,
} from '@apps/runway/engine/billShare';
import { getStretchesOf } from '@apps/runway/engine/billStretches';
import { capEnding } from '@apps/runway/engine/endings';
import {
  planBillPayments,
  type DraftBillInput,
} from '@apps/runway/engine/demands';
import { NO_PROGRESS } from '@apps/runway/engine/progress';
import {
  getVersionStretches,
  resolveCurrentOrNext,
} from '@apps/runway/engine/resolve';
import { runNow } from '@apps/runway/engine/lookahead';
import {
  computeLookaheadSteps,
  getComingView,
  selectLookahead,
  selectLookaheadArgs,
} from '@apps/runway/store/selectors/lookaheadSelectors';
import {
  computeDraftView,
  selectBillProgress,
  selectBills,
  selectDraftHeldByItem,
  selectRefillWaitingIds,
  selectSettledKey,
  selectStance,
  type DraftView,
  selectComingDays,
  selectGoals,
  selectHeldByItem,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectBillFillFacts } from '@apps/runway/store/selectors/billFillSelectors';
import type { ChangeStanding } from '@apps/runway/utils/describeChange';
import { withDayPayload } from '@apps/runway/utils/startFields';
import { getBillShorts } from '@apps/runway/utils/homeCards';
import { dropBillPayShorts } from '@apps/runway/utils/lookaheadText';
import type { ComingDay } from '@apps/runway/engine/comingDays';
import type {
  BillFundedBy,
  BillSealed,
  BillVersion,
  EnvelopeSealed,
  GoalSealed,
  OpenDay,
  OpenVersion,
  Pairing,
  PlanItemDoc,
  Stance,
} from '@apps/runway/types';

type Slice = RootState['runway'];

export interface PreviewInputs {
  items: Slice['items'];
  versions: Slice['versions'];
  openDays: Slice['days'];
  stance: Stance;
  today: number;
  heldByItem: Record<string, number>;
  /** The envelopes waiting to fall below their start-again level. */
  waitingIds: ReadonlySet<string>;
  settledKey: string;
  billProgress: Record<string, BillProgressInput>;
  /** The walks of the plan as it stands and with the change; without them each pay is drafted alone. */
  walkedBefore?: Lookahead;
  walkedAfter?: Lookahead;
}

export const getPreviewInputs = (
  state: RootState,
  today: number,
): PreviewInputs => ({
  items: state.runway.items,
  versions: state.runway.versions,
  openDays: state.runway.days,
  stance: selectStance(state),
  today,
  heldByItem: selectDraftHeldByItem(state),
  waitingIds: selectRefillWaitingIds(state),
  settledKey: selectSettledKey(state),
  billProgress: selectBillProgress(state),
});

export type PreviewVersion = Parameters<typeof layerVersion<OpenVersion>>[1];

/** What is layered over the real plan to see its effect: a version, an item that ends or is archived, or one income day's own payload. */
export type PreviewChange =
  | {
      kind: 'version';
      version: PreviewVersion;
      unpin?: PreviewUnpin;
      /** Money the change moves as it starts: an item gives up what it holds and the other (Free to Spend when null) gains it. */
      move?: { fromId: string | null; toId: string | null; cents: number };
      /** Items that end on `endedAt` with the change, such as the bills an event made when it is called off. */
      ends?: { itemIds: string[]; endedAt: number };
    }
  | {
      kind: 'versions';
      versions: PreviewVersion[];
      unpin?: PreviewUnpin;
      /** What each income day's own payload for an item becomes with the change; null removes it. */
      dayEdits?: {
        dayKey: string;
        itemId: string;
        payload: EnvelopeSealed | GoalSealed | null;
      }[];
    }
  | {
      /** An item that is not saved yet, with what it will hold the day it is added. */
      kind: 'addItem';
      item: PlanItemDoc;
      version: PreviewVersion;
      heldCents: number;
      /** For a bill: the plan's starting day, which money already set aside for it counts from. */
      heldOn?: number | null;
    }
  | {
      /** A cost handed to a bill that is not saved yet: the bill's first version and the item's, with the money brought along. */
      kind: 'makeBill';
      item: PlanItemDoc;
      versions: PreviewVersion[];
      itemId: string;
      bringCents: number;
      /** Money the item gives to Free to Spend instead of the bill. */
      freeCents: number;
      on: number;
    }
  | { kind: 'end'; itemId: string; endedAt: number }
  | { kind: 'archive'; itemId: string; archivedAt: number }
  | {
      kind: 'day';
      day: Pick<ComingDay, 'dayKey' | 'payLineId' | 'sourceId' | 'on'>;
      itemId: string;
      payload: EnvelopeSealed | GoalSealed;
    }
  | {
      kind: 'dayBill';
      day: Pick<ComingDay, 'dayKey' | 'payLineId' | 'sourceId' | 'on'>;
      billId: string;
      cents: number;
    }
  | {
      /** What one pay puts toward a Horizon item on top of its costs; 0 takes it back. */
      kind: 'dayHorizon';
      day: Pick<ComingDay, 'dayKey' | 'payLineId' | 'sourceId' | 'on'>;
      itemId: string;
      cents: number;
    }
  | {
      kind: 'dayPairings';
      day: Pick<ComingDay, 'dayKey' | 'payLineId' | 'sourceId' | 'on'>;
      pairings: Pairing[];
    };

export const layerDay = (
  openDays: Slice['days'],
  change: Extract<
    PreviewChange,
    { kind: 'day' | 'dayBill' | 'dayHorizon' | 'dayPairings' }
  >,
): OpenDay[] => {
  const { day } = change;
  const existing = openDays.find((entry) => entry.id === day.dayKey);
  const base: OpenDay = existing ?? {
    id: day.dayKey,
    payLineId: day.payLineId,
    sourceId: day.sourceId,
    expectedOn: day.on,
    arrivedOn: null,
    confirmedAt: null,
    status: 'draft',
    doneLineIds: [],
    handDoneLineIds: [],
    handUndoneLineIds: [],
    moveNotes: {},
    override: {
      pairings: null,
      holdResolutions: {},
      payloads: {},
      billCents: {},
      horizonCents: null,
    },
  };
  const getOverride = (): OpenDay['override'] => {
    if (change.kind === 'dayPairings')
      return { ...base.override, pairings: change.pairings };
    if (change.kind === 'day')
      return {
        ...base.override,
        payloads: {
          ...base.override.payloads,
          [change.itemId]: change.payload,
        },
      };
    if (change.kind === 'dayHorizon')
      return {
        ...base.override,
        horizonCents: {
          ...base.override.horizonCents,
          [change.itemId]: change.cents,
        },
      };
    return {
      ...base.override,
      billCents: {
        ...base.override.billCents,
        [change.billId]: change.cents,
      },
    };
  };
  const layered: OpenDay = { ...base, override: getOverride() };
  return [...openDays.filter((entry) => entry.id !== day.dayKey), layered];
};

/** The open days without the figures set for one bill, as a change that replaces them would leave them. */
/** Which days' figures for one bill a change replaces: from the day it starts, up to where a temporary one ends. */
export interface PreviewUnpin {
  billId: string;
  from: number;
  until: number | null;
}

const unpin = (openDays: Slice['days'], scope: PreviewUnpin | undefined) =>
  scope === undefined
    ? openDays
    : openDays.map((entry) =>
        Object.hasOwn(entry.override.billCents ?? {}, scope.billId) &&
        entry.expectedOn >= scope.from &&
        (scope.until === null || entry.expectedOn < scope.until)
          ? {
              ...entry,
              override: {
                ...entry.override,
                billCents: Object.fromEntries(
                  Object.entries(entry.override.billCents).filter(
                    ([id]) => id !== scope.billId,
                  ),
                ),
              },
            }
          : entry,
      );

const layerDayEdits = (
  openDays: Slice['days'],
  edits: Extract<PreviewChange, { kind: 'versions' }>['dayEdits'],
) =>
  (edits ?? []).reduce(
    (days, edit) =>
      days.map((entry) =>
        entry.id === edit.dayKey
          ? {
              ...entry,
              override: {
                ...entry.override,
                payloads: withDayPayload(
                  entry.override.payloads,
                  edit.itemId,
                  edit.payload,
                ),
              },
            }
          : entry,
      ),
    openDays,
  );

// A saved item is newer than every item already there, which is what breaks a tie in the order.
const asNewest = <T extends { createdAt: number }>(
  item: T,
  items: readonly { createdAt: number }[],
): T => ({
  ...item,
  createdAt:
    Math.max(item.createdAt, ...items.map(({ createdAt }) => createdAt)) + 1,
});

const layerPlan = (
  inputs: Pick<PreviewInputs, 'items' | 'versions' | 'openDays'>,
  change: PreviewChange,
) => {
  const { items, versions, openDays } = inputs;
  if (change.kind === 'version') {
    const { ends } = change;
    return {
      items: ends
        ? items.map((item) =>
            ends.itemIds.includes(item.id)
              ? { ...item, endedAt: ends.endedAt }
              : item,
          )
        : items,
      versions: layerVersion<OpenVersion>(versions, change.version),
      openDays: unpin(openDays, change.unpin),
    };
  }
  if (change.kind === 'makeBill') {
    return {
      items: [...items, asNewest(change.item, items)],
      versions: [
        ...versions,
        ...change.versions.map((version, index) => ({
          ...layerVersion<OpenVersion>([], version)[0],
          id: `${WHAT_IF_VERSION_ID}-${index}`,
        })),
      ],
      openDays,
    };
  }
  if (change.kind === 'versions') {
    return {
      items,
      versions: [
        ...versions,
        ...change.versions.map((version, index) => ({
          ...layerVersion<OpenVersion>([], version)[0],
          id: `${WHAT_IF_VERSION_ID}-${index}`,
        })),
      ],
      openDays: layerDayEdits(unpin(openDays, change.unpin), change.dayEdits),
    };
  }
  if (change.kind === 'addItem') {
    return {
      items: [...items, asNewest(change.item, items)],
      versions: layerVersion<OpenVersion>(versions, change.version),
      openDays,
    };
  }
  if (change.kind === 'end') {
    return {
      items: items.map((item) =>
        item.id === change.itemId ? { ...item, endedAt: change.endedAt } : item,
      ),
      versions,
      openDays,
    };
  }
  if (change.kind === 'archive') {
    return {
      items: items.map((item) =>
        item.id === change.itemId
          ? { ...item, archivedAt: change.archivedAt }
          : item,
      ),
      versions,
      openDays,
    };
  }
  return { items, versions, openDays: layerDay(openDays, change) };
};

/** The held money and bill progress as a made bill leaves them: the item holds what moved less, and the bill counts what it was brought as set aside from the day it moved. */
const withBrought = (
  inputs: Pick<PreviewInputs, 'heldByItem' | 'billProgress'>,
  change: PreviewChange,
) =>
  change.kind === 'addItem' &&
  change.item.kind === 'bill' &&
  change.heldCents > 0 &&
  change.heldOn != null
    ? {
        heldByItem: {
          ...inputs.heldByItem,
          [change.item.id]: change.heldCents,
        },
        billProgress: {
          ...inputs.billProgress,
          [change.item.id]: {
            funded: [
              {
                dayKey: START_DAY_KEY,
                on: change.heldOn,
                cents: change.heldCents,
              },
            ],
            paid: [],
            startDate: change.heldOn,
          },
        },
      }
    : change.kind === 'version' && change.move
      ? {
          heldByItem: {
            ...inputs.heldByItem,
            ...Object.fromEntries(
              [
                ...(change.move.fromId === null
                  ? []
                  : [[change.move.fromId, -change.move.cents] as const]),
                ...(change.move.toId === null
                  ? []
                  : [[change.move.toId, change.move.cents] as const]),
              ].map(([itemId, cents]) => [
                itemId,
                Math.max(0, (inputs.heldByItem[itemId] ?? 0) + cents),
              ]),
            ),
          },
          billProgress: inputs.billProgress,
        }
      : change.kind !== 'makeBill' || change.bringCents + change.freeCents <= 0
        ? inputs
        : {
            heldByItem: {
              ...inputs.heldByItem,
              [change.itemId]: Math.max(
                0,
                (inputs.heldByItem[change.itemId] ?? 0) -
                  change.bringCents -
                  change.freeCents,
              ),
            },
            billProgress:
              change.bringCents <= 0
                ? inputs.billProgress
                : {
                    ...inputs.billProgress,
                    [change.item.id]: {
                      funded: [
                        {
                          dayKey: `moved_${WHAT_IF_VERSION_ID}`,
                          on: change.on,
                          cents: change.bringCents,
                          isMoved: true,
                        },
                      ],
                      paid: [],
                    },
                  },
          };

/** A bill, envelope or goal not saved yet, as the preview layers it over the plan; dates and ids only, nothing is written. */
export const toAddedChange = (
  id: string,
  kind: 'bill' | 'envelope' | 'goal',
  payload: PreviewVersion['payload'],
  from: number,
  today: number,
  heldCents: number,
  heldOn: number | null = null,
): string =>
  JSON.stringify({
    kind: 'addItem',
    item: {
      id,
      kind,
      parentId: null,
      createdAt: today,
      endedAt: null,
      archivedAt: null,
      heldReleasedOn: null,
      becameItemId: null,
    },
    version: {
      itemId: id,
      kind,
      effectiveFrom: from,
      effectiveUntil: null,
      changeId: 'what-if',
      payload,
    },
    heldCents,
    heldOn,
  });

export interface PreviewDay {
  dayKey: string;
  on: number;
  title: string;
  /** `changed` moves a day's lines or Free to Spend; the others are a day the change adds or takes away. */
  kind: 'changed' | 'added' | 'removed';
  effect: DayEffect;
  /** What the pay as it stands puts toward each item, which can be less than the item asks for. */
  givenBefore: Record<string, number>;
  /** Names for the lines, by item id. */
  names: Record<string, { name: string; emoji: string | null }>;
  /** Goals that ask this pay for nothing because they hold their target by then. */
  fullIds?: string[];
}

const emptyEffect = (
  moneyCents: number,
  freeCents: number,
  side: 'before' | 'after',
): DayEffect => ({
  freeBeforeCents: side === 'before' ? freeCents : 0,
  freeAfterCents: side === 'after' ? freeCents : 0,
  moneyBeforeCents: side === 'before' ? moneyCents : 0,
  moneyAfterCents: side === 'after' ? moneyCents : 0,
  lines: [],
  shortened: [],
});

/**
 * Each upcoming income day the change moves, from the engine run on the real plan and again with the
 * change layered over it. The saved result is the same computation over the saved version.
 */
const MAX_KEPT_PREVIEWS = 8;

interface SharedJob<T> {
  steps: Generator<void, T>;
  done?: { value: T };
}

// Two readers of one change step the same walk, so it is worked out once however they overlap.
function* shareSteps<T>(
  kept: Map<string, SharedJob<T>>,
  key: string,
  start: () => Generator<void, T>,
): Generator<void, T> {
  const job: SharedJob<T> = kept.get(key) ?? { steps: start() };
  if (!kept.has(key)) {
    if (kept.size >= MAX_KEPT_PREVIEWS) kept.clear();
    kept.set(key, job);
  }
  while (job.done === undefined) {
    try {
      const step = job.steps.next();
      if (step.done) job.done = { value: step.value };
    } catch (error) {
      kept.delete(key);
      throw error;
    }
    if (job.done === undefined) yield;
  }
  return job.done.value;
}

const keptDays = new WeakMap<
  Slice['versions'],
  Map<string, SharedJob<PreviewDay[]> & { inputs?: PreviewInputs }>
>();

/** `previewChange` a day at a time; the same change over the same plan is worked out once. */
export function* previewChangeSteps(
  inputs: PreviewInputs,
  change: PreviewChange,
): Generator<void, PreviewDay[]> {
  const key = JSON.stringify(change);
  const kept = keptDays.get(inputs.versions) ?? new Map();
  keptDays.set(inputs.versions, kept);
  const found = kept.get(key)?.inputs;
  const isStale =
    found !== undefined &&
    (Object.keys({ ...found, ...inputs }) as (keyof PreviewInputs)[]).some(
      (name) => found[name] !== inputs[name],
    );
  if (isStale) kept.delete(key);
  if (!kept.has(key))
    kept.set(key, { steps: walkChange(inputs, change), inputs });
  return yield* shareSteps(kept, key, () => walkChange(inputs, change));
}

export const previewChange = (
  inputs: PreviewInputs,
  change: PreviewChange,
): PreviewDay[] => runNow(previewChangeSteps(inputs, change));

function* walkChange(
  inputs: PreviewInputs,
  change: PreviewChange,
): Generator<void, PreviewDay[]> {
  const { items, versions, openDays, stance, today } = inputs;
  const layered = layerPlan(inputs, change);
  const settled = new Set(
    inputs.settledKey === '' ? [] : inputs.settledKey.split(','),
  );
  const daysOf = (source: {
    items: Slice['items'];
    versions: Slice['versions'];
  }) =>
    buildComingDays(source.items, source.versions, today).filter(
      (day) => !settled.has(day.dayKey),
    );
  const brought = withBrought(inputs, change);
  const heldWith =
    change.kind === 'addItem'
      ? { ...inputs.heldByItem, [change.item.id]: change.heldCents }
      : brought.heldByItem;
  const draftOf = (source: typeof layered, day: ComingDay) =>
    getComingView(
      source === layered ? inputs.walkedAfter : inputs.walkedBefore,
      day,
      today,
      () =>
        computeDraftView(
          source.items,
          source.versions,
          stance,
          source.openDays,
          day.dayKey,
          today,
          source === layered ? heldWith : inputs.heldByItem,
          inputs.waitingIds,
          inputs.settledKey,
          source === layered ? brought.billProgress : inputs.billProgress,
        ),
    );
  const real = { items, versions, openDays };
  const union = new Map(
    [...daysOf(real), ...daysOf(layered)].map((day) => [day.dayKey, day]),
  );
  const ordered = [...union.values()].sort(
    (a, b) =>
      a.on - b.on || (a.dayKey < b.dayKey ? -1 : a.dayKey > b.dayKey ? 1 : 0),
  );

  const goalIds = new Set(
    layered.items.filter((item) => item.kind === 'goal').map(({ id }) => id),
  );

  function* effectOf(
    day: (typeof ordered)[number],
  ): Generator<void, PreviewDay[]> {
    const before = draftOf(real, day);
    yield;
    const after = draftOf(layered, day);
    const title = day.sourceName ?? day.payLineName;
    const names = { ...before?.items, ...after?.items };
    const givenBefore = (before?.draft.lines ?? []).reduce<
      Record<string, number>
    >(
      (given, line) =>
        line.repaysFree
          ? given
          : {
              ...given,
              [line.itemId]: (given[line.itemId] ?? 0) + line.cents,
            },
      {},
    );
    if (before && after) {
      const effect = compareDrafts(before.draft, after.draft);
      // A set amount every pay is cut to nothing only by a target already met.
      const fullIds = after.draft.lines
        .filter(
          (line) =>
            goalIds.has(line.itemId) &&
            line.reason.cadence === 'everyIncomeDay' &&
            line.ask.kind === 'exact' &&
            line.demandCents === 0 &&
            line.shortBy === 0,
        )
        .map((line) => line.itemId);
      return effect
        ? [
            {
              dayKey: day.dayKey,
              on: day.on,
              title,
              kind: 'changed',
              effect,
              givenBefore,
              names,
              fullIds,
            },
          ]
        : [];
    }
    if (after) {
      return [
        {
          dayKey: day.dayKey,
          on: day.on,
          title,
          kind: 'added',
          effect: emptyEffect(
            after.draft.moneyCents,
            after.draft.freeToSpend.cents,
            'after',
          ),
          givenBefore,
          names,
        },
      ];
    }
    if (before) {
      return [
        {
          dayKey: day.dayKey,
          on: day.on,
          title,
          kind: 'removed',
          effect: emptyEffect(
            before.draft.moneyCents,
            before.draft.freeToSpend.cents,
            'before',
          ),
          givenBefore,
          names,
        },
      ];
    }
    return [];
  }
  // A change far ahead moves no early day, so the walk goes on until enough moved days are found.
  const found: PreviewDay[] = [];
  for (const day of ordered) {
    if (found.length >= MAX_PREVIEW_DAYS) break;
    found.push(...(yield* effectOf(day)));
    yield;
  }
  return found.slice(0, MAX_PREVIEW_DAYS);
}

/** What a pay puts toward a Horizon item on top of its costs once the change is layered over the plan: the part it carries and the part it has no room for. */
export function previewHorizonPut(
  inputs: PreviewInputs,
  change: Extract<PreviewChange, { kind: 'dayHorizon' }>,
): { putCents: number; shortCents: number } {
  const layered = layerPlan(inputs, change);
  const view = getComingView(
    inputs.walkedBefore,
    change.day,
    inputs.today,
    () =>
      computeDraftView(
        layered.items,
        layered.versions,
        inputs.stance,
        layered.openDays,
        change.day.dayKey,
        inputs.today,
        inputs.heldByItem,
        inputs.waitingIds,
        inputs.settledKey,
        inputs.billProgress,
      ),
    layered.openDays,
  );
  const lineId = getHorizonExtraLineId(change.day.dayKey, change.itemId);
  const line = view?.draft.lines.find((entry) => entry.lineId === lineId);
  return { putCents: line?.cents ?? 0, shortCents: line?.shortBy ?? 0 };
}

export interface ItemShortsReading {
  shorts: { on: number; cents: number }[];
  carriedCents: number;
  askedCents: number;
  /** Pays in the window that were asked for something. */
  payCount: number;
  /** Pays in the window that put in something. */
  roomCount: number;
}

/** What one item's cost lines ask of each coming pay and get from it, leaving a short the lookahead already warns about out of `shorts` only, so the two never warn twice while the totals still count every cost. */
export function previewItemShorts(
  inputs: PreviewInputs,
  change: PreviewChange,
  itemId: string,
): ItemShortsReading {
  const { stance, today } = inputs;
  const layered = layerPlan(inputs, change);
  const settled = new Set(
    inputs.settledKey === '' ? [] : inputs.settledKey.split(','),
  );
  const brought = withBrought(inputs, change);
  const heldWith =
    change.kind === 'addItem'
      ? { ...inputs.heldByItem, [change.item.id]: change.heldCents }
      : brought.heldByItem;
  const allComing = withDayPairings(
    buildComingDays(layered.items, layered.versions, today),
    getDayPairingMap(layered.openDays),
  );
  const coming = allComing.filter((day) => !settled.has(day.dayKey));
  const rows = coming.slice(0, MAX_PREVIEW_DAYS).map((day) => {
    const view = getComingView(inputs.walkedAfter, day, today, () =>
      computeDraftView(
        layered.items,
        layered.versions,
        stance,
        layered.openDays,
        day.dayKey,
        today,
        heldWith,
        inputs.waitingIds,
        inputs.settledKey,
        brought.billProgress,
      ),
    );
    const nextOn =
      allComing.find((next) => next.on > day.on)?.on ??
      Number.POSITIVE_INFINITY;
    const lines = (view?.draft.lines ?? []).filter(
      (line) => line.itemId === itemId && line.cost && !line.repaysFree,
    );
    const isFlagged = (line: (typeof lines)[number]) =>
      line.shortBy > 0 &&
      (line.tier === 'must' || (line.cost?.dueOn ?? nextOn) < nextOn);
    return {
      on: day.on,
      short: lines.reduce(
        (sum, line) => (isFlagged(line) ? sum : sum + line.shortBy),
        0,
      ),
      asked: lines.reduce((sum, line) => sum + line.cents + line.shortBy, 0),
      carried: lines.reduce((sum, line) => sum + line.cents, 0),
    };
  });
  return {
    shorts: rows
      .filter((row) => row.short > 0)
      .map(({ on, short }) => ({ on, cents: short })),
    carriedCents: rows.reduce((sum, row) => sum + row.carried, 0),
    askedCents: rows.reduce((sum, row) => sum + row.asked, 0),
    payCount: rows.filter((row) => row.asked > 0).length,
    roomCount: rows.filter((row) => row.carried > 0).length,
  };
}

/** The store as the change would leave it. */
const layerState = (
  state: RootState,
  today: number,
  change: PreviewChange,
): RootState => {
  const { items, versions, openDays } = layerPlan(
    {
      items: state.runway.items,
      versions: state.runway.versions,
      openDays: state.runway.days,
    },
    change,
  );
  const getPreviewMove = () => {
    if (
      change.kind === 'makeBill' &&
      change.bringCents + change.freeCents > 0
    ) {
      return {
        date: change.on,
        fromId: change.itemId,
        toId: change.bringCents > 0 ? change.item.id : null,
        cents: change.bringCents + change.freeCents,
      };
    }
    return change.kind === 'version' && change.move && change.move.cents > 0
      ? { date: today, ...change.move }
      : null;
  };
  const previewMove = getPreviewMove();
  // Money already set aside for a new bill is saved as a starting amount, so the walks read it as one.
  const startMoves =
    change.kind === 'addItem' &&
    change.item.kind === 'bill' &&
    change.heldCents > 0 &&
    change.heldOn != null
      ? [
          {
            id: `start_${WHAT_IF_VERSION_ID}`,
            kind: 'start' as const,
            date: change.heldOn,
            refId: change.item.id,
            reversesMoveId: null,
            createdAt: Number.MAX_SAFE_INTEGER,
            payload: {
              amountCents: change.heldCents,
              holding: 'bill' as const,
            },
          },
        ]
      : [];
  const layeredState = {
    ...state,
    runway: {
      ...state.runway,
      items,
      versions,
      days: openDays,
      moves: previewMove
        ? [
            ...state.runway.moves,
            {
              id: `moved_${WHAT_IF_VERSION_ID}`,
              kind: 'transfer' as const,
              date: previewMove.date,
              refId: previewMove.fromId ?? previewMove.toId,
              reversesMoveId: null,
              createdAt: Number.MAX_SAFE_INTEGER,
              payload: {
                fromId: previewMove.fromId,
                toId: previewMove.toId,
                cents: previewMove.cents,
                note: null,
                isOutside: false,
                route: null,
              },
            },
          ]
        : [...state.runway.moves, ...startMoves],
    },
  };
  return layeredState;
};

const readBillShorts = (
  source: RootState,
  today: number,
  lookahead: Lookahead,
) => {
  const facts = selectBillFillFacts(source, today, lookahead);
  const bills = selectBills(source, today);
  const shorts = getBillShorts(
    facts,
    [],
    lookahead.due,
    Object.fromEntries(
      bills.map(({ item, version }) => [item.id, version.payload.name]),
    ),
  ).filter((short) => bills.some(({ item }) => item.id === short.itemId));
  return { isReady: facts.isReady, bills, shorts };
};

// A pay's short share of a bill or a cost is replaced by what the payment's own row says.
const withRuledShorts = (
  source: RootState,
  today: number,
  lookahead: Lookahead,
): Lookahead => {
  const toShort = (
    itemId: string,
    name: string,
    on: number,
    cents: number,
  ) => ({
    kind: 'short' as const,
    on,
    dayKey: `due_${itemId}`,
    itemId,
    name,
    shortBy: cents,
    tier: 'must' as const,
  });
  const bills = readBillShorts(source, today, lookahead)
    .shorts.filter(
      (short, index, list) =>
        list.findIndex((other) => other.itemId === short.itemId) === index &&
        !lookahead.problems.some(
          (problem) =>
            problem.kind === 'noIncome' && problem.billId === short.itemId,
        ),
    )
    .map((short) => ({
      ...toShort(short.itemId, short.name, short.openDueOn, short.shortCents),
      costId: null,
      isBill: true,
    }));
  const costs = lookahead.horizonShort
    .filter((short) => short.kind === 'pays')
    .map((short) => ({
      ...toShort(short.itemId, short.name, short.dueOn, short.shortCents),
      costId: 'pays',
      isBill: false,
    }));
  return {
    ...lookahead,
    problems: [...dropBillPayShorts(lookahead.problems), ...bills, ...costs],
  };
};

type LayeredWalk = { layered: RootState; after: Lookahead };

const layeredWalks = new WeakMap<
  RootState['runway'],
  Map<string, SharedJob<LayeredWalk>>
>();

function* walkLayer(
  state: RootState,
  today: number,
  change: PreviewChange,
): Generator<void, LayeredWalk> {
  const layered = layerState(state, today, change);
  yield;
  const args = selectLookaheadArgs(
    layered,
    today,
    change.kind === 'addItem'
      ? { [change.item.id]: change.heldCents }
      : undefined,
  );
  yield;
  const after = yield* computeLookaheadSteps(...args);
  return { layered, after };
}

// A layered state is new on every call, so two readings of one change would walk the plan twice.
export function walkLayeredSteps(
  state: RootState,
  today: number,
  change: PreviewChange,
): Generator<void, LayeredWalk> {
  const kept = layeredWalks.get(state.runway) ?? new Map();
  layeredWalks.set(state.runway, kept);
  return shareSteps(kept, JSON.stringify([today, change]), () =>
    walkLayer(state, today, change),
  );
}

const walkLayered = (state: RootState, today: number, change: PreviewChange) =>
  runNow(walkLayeredSteps(state, today, change));

/** The plan's inputs with both walks, so a coming pay is drafted after the ones before it. */
export function* walkedInputSteps(
  state: RootState,
  today: number,
  change: PreviewChange,
): Generator<void, PreviewInputs> {
  const { after } = yield* walkLayeredSteps(state, today, change);
  yield;
  return {
    ...getPreviewInputs(state, today),
    walkedBefore: selectLookahead(state, today),
    walkedAfter: after,
  };
}

/** How far the plan holds as it stands and with the change layered over it, from the same lookahead Home reads. */
export function previewLookahead(
  state: RootState,
  today: number,
  change: PreviewChange,
): { before: Lookahead; after: Lookahead } {
  const { layered, after } = walkLayered(state, today, change);
  const result = {
    before: withRuledShorts(state, today, selectLookahead(state, today)),
    after: withRuledShorts(layered, today, after),
  };
  return result;
}

/** What is short by its day before the change and after it, by the rule every screen reads. */
export function previewStanding(
  state: RootState,
  today: number,
  change: PreviewChange,
): ChangeStanding {
  const { layered, after: walked } = walkLayered(state, today, change);
  const lookaheads = { before: selectLookahead(state, today), after: walked };
  const read = (source: RootState, lookahead: Lookahead) => {
    const { isReady, bills, shorts } = readBillShorts(source, today, lookahead);
    const payments = selectBillFillFacts(source, today, lookahead).payments;
    return {
      isReady,
      open: shorts.flatMap((short) => {
        const payment = payments[short.itemId]?.find(
          (entry) => entry.dueOn === short.openDueOn,
        );
        return payment && payment.payOn > today
          ? [
              {
                itemId: short.itemId,
                dueOn: short.openDueOn,
                payOn: payment.payOn,
                cents: short.shortCents,
              },
            ]
          : [];
      }),
      names: Object.fromEntries(
        bills.map(({ item, version }) => [item.id, version.payload.name]),
      ),
      musts: new Set(
        bills
          .filter(({ version }) => version.payload.priority === 'must')
          .map(({ item }) => item.id),
      ),
      cents: shorts.reduce<Record<string, number>>(
        (sum, short) => ({
          ...sum,
          [short.itemId]: (sum[short.itemId] ?? 0) + short.shortCents,
        }),
        {},
      ),
    };
  };
  const before = read(state, lookaheads.before);
  const after = read(layered, lookaheads.after);
  const ids = [
    ...new Set([...Object.keys(before.cents), ...Object.keys(after.cents)]),
  ];
  return {
    bills: Object.fromEntries(
      ids.map((id) => [
        id,
        {
          name: after.names[id] ?? before.names[id],
          beforeCents: before.cents[id] ?? 0,
          afterCents: after.cents[id] ?? 0,
          open: after.open
            .filter((entry) => entry.itemId === id)
            .map(({ dueOn, payOn, cents }) => ({
              payOn,
              dueOn,
              cents: Math.max(
                0,
                cents -
                  (before.open.find(
                    (other) => other.itemId === id && other.dueOn === dueOn,
                  )?.cents ?? 0),
              ),
            })),
        },
      ]),
    ),
    payOns: selectComingDays(layered, today)
      .filter((day) => day.carriesNoShares !== true)
      .map((day) => day.on),
    // Nothing is called covered before the money has been read.
    isMustShort:
      !after.isReady ||
      Object.keys(after.cents).some((id) => after.musts.has(id)) ||
      dropBillPayShorts(lookaheads.after.problems).some(
        (problem) => problem.kind === 'short' && problem.tier === 'must',
      ),
  };
}

/** The income day each goal is full on with the change layered over the plan, null when the walked days never fill it. */
export function previewGoalReach(
  state: RootState,
  today: number,
  change: PreviewChange,
): Record<string, number | null> {
  const { layered, after } = walkLayered(state, today, change);
  const held = selectHeldByItem(layered);
  return Object.fromEntries(
    selectGoals(layered, today).map(({ item, version }) => {
      const remaining = version.payload.targetCents - (held[item.id] ?? 0);
      const reached = after.steps.reduce<{ sum: number; on: number | null }>(
        (acc, step) => {
          const sum =
            acc.sum +
            step.lines.reduce(
              (total, line) =>
                total + (line.itemId === item.id ? line.cents : 0),
              0,
            );
          return {
            sum,
            on: acc.on === null && sum >= remaining ? step.on : acc.on,
          };
        },
        { sum: 0, on: null },
      );
      return [item.id, reached.on];
    }),
  );
}

/** Where the days the person changed for themselves go when a change moves their payday; nothing moves for any other change. */
export function previewOverrideCarry(
  inputs: Pick<
    PreviewInputs,
    'items' | 'versions' | 'openDays' | 'today' | 'settledKey'
  >,
  change: PreviewChange,
): OverrideCarry {
  const written =
    change.kind === 'version'
      ? [change.version]
      : change.kind === 'versions'
        ? change.versions
        : [];
  if (
    written.length === 0 ||
    written.some((entry) => entry.kind !== 'payLine')
  ) {
    return { carried: [], stranded: [] };
  }
  const { items, versions, openDays, today } = inputs;
  const settled = new Set(
    inputs.settledKey === '' ? [] : inputs.settledKey.split(','),
  );
  const daysOf = (source: readonly OpenVersion[]) =>
    buildComingDays(items, source, today).filter(
      (day) => !settled.has(day.dayKey),
    );
  const result = planOverrideCarry(
    openDays,
    daysOf(versions),
    daysOf(layerPlan({ items, versions, openDays }, change).versions),
  );
  return result;
}

export interface BillShareView {
  share: BillShareEffect;
  /** The bill's own line on each pay in the payment's window, as the day screens draw it, before and after. */
  rows: {
    dayKey: string;
    on: number;
    beforeCents: number;
    afterCents: number;
    isPinned: boolean;
  }[];
  /** Other items whose lines move, one entry per pay. */
  others: {
    itemId: string;
    dayKey: string;
    on: number;
    name: string;
    beforeCents: number;
    afterCents: number;
  }[];
  /** What the pay leaves after its lines, as it is and with the change. */
  leftBeforeCents: number;
  leftAfterCents: number;
  /** What the pay brings in all. */
  dayMoneyCents: number;
  /** What the pay has left for this bill after the lines drawn before it. */
  availableCents: number;
  /** Whether a Paid from rule would give every payment to the horizon exactly one pay to come from. */
  isRuleClean: (
    rule: Extract<BillFundedBy, { kind: 'pay' | 'lastBefore' }>,
  ) => boolean;
}

const beforeCache = new WeakMap<
  object,
  { deps: unknown[]; drafts: Map<string, DraftView | null> }
>();

/** The day drafts as they are now, kept while the plan they were drawn from is the same, so typing a figure redraws only the layered ones. */
const getBeforeDrafts = (
  inputs: PreviewInputs,
  draftOf: (source: Slice['days'], dayKey: string) => DraftView | null,
) => {
  const deps = [
    inputs.items,
    inputs.versions,
    inputs.stance,
    inputs.today,
    inputs.heldByItem,
    inputs.waitingIds,
    inputs.settledKey,
    inputs.billProgress,
    inputs.walkedBefore,
  ];
  const known = beforeCache.get(inputs.openDays);
  const entry =
    known && known.deps.every((value, index) => value === deps[index])
      ? known
      : { deps, drafts: new Map<string, DraftView | null>() };
  beforeCache.set(inputs.openDays, entry);
  return (dayKey: string) => {
    if (!entry.drafts.has(dayKey)) {
      entry.drafts.set(dayKey, draftOf(inputs.openDays, dayKey));
    }
    return entry.drafts.get(dayKey) ?? null;
  };
};

/** What setting one pay's share of a bill to `cents` does: each pay of the payment's window as its day screen draws it (the same drafts, before and after), the other items that move and the pay's own leftover. Null when the pay is not in a payment's window. */
export function previewBillShareView(
  inputs: PreviewInputs,
  change: Extract<PreviewChange, { kind: 'dayBill' }>,
): BillShareView | null {
  const { items, versions, openDays, stance, today } = inputs;
  const { day, billId, cents } = change;
  const settled = new Set(
    inputs.settledKey === '' ? [] : inputs.settledKey.split(','),
  );
  const coming = withDayPairings(
    buildComingDays(items, versions, today).filter(
      (entry) => !settled.has(entry.dayKey),
    ),
    getDayPairingMap(openDays),
  );
  const item = items.find((entry) => entry.id === billId);
  const version = resolveCurrentOrNext(
    versions.filter((entry) => entry.kind === 'bill'),
    billId,
    day.on,
  );
  if (!item || !version || version.kind !== 'bill') return null;
  const { payload } = version;
  const fixed = getFixedByBill(openDays).get(billId);
  const billInput: DraftBillInput = {
    itemId: item.id,
    createdAt: item.createdAt,
    priority: payload.priority,
    orderIndex: payload.orderIndex,
    amount: payload.amount,
    stanceOverride: payload.stanceOverride ?? null,
    schedule: payload.timing.schedule,
    ending: capEnding(payload.ending, item.endedAt),
    fundedBy: payload.fundedBy,
    payOnDay: payload.payOnDay ?? null,
    stretches: getStretchesOf(versions, item),
    fixed,
    paired: getPairedByBill(versions, openDays, coming, stance).get(billId),
    oneTimePayLineIds: getOneTimePayLineIds(versions),
    progress: inputs.billProgress[billId] ?? NO_PROGRESS,
    today,
  };
  const horizon = addUtcMonths(today, LOOKAHEAD_MONTHS);
  const share = previewBillShare(
    billInput,
    coming,
    horizon,
    stance,
    day.dayKey,
    cents,
    { today },
  );
  if (!share) return null;
  const layered = layerDay(openDays, { ...change, cents: share.cents });
  const draftOf = (source: Slice['days'], dayKey: string) => {
    const alone = () =>
      computeDraftView(
        items,
        versions,
        stance,
        source,
        dayKey,
        today,
        inputs.heldByItem,
        inputs.waitingIds,
        inputs.settledKey,
        inputs.billProgress,
        { isCached: false, coming },
      );
    const entry = coming.find((other) => other.dayKey === dayKey);
    return entry
      ? getComingView(inputs.walkedBefore, entry, today, alone, source)
      : alone();
  };
  const beforeOf = getBeforeDrafts(inputs, draftOf);
  const pairs = share.window.map((entry) => ({
    entry,
    before: beforeOf(entry.dayKey),
    after: draftOf(layered, entry.dayKey),
  }));
  const billLine = (view: DraftView | null) =>
    view?.draft.lines.find((line) => line.itemId === billId) ?? null;
  const billCents = (view: DraftView | null) => billLine(view)?.cents ?? 0;
  const rows = pairs
    .map(({ entry, before, after }) => ({
      dayKey: entry.dayKey,
      on: entry.on,
      beforeCents: billCents(before),
      afterCents: billCents(after),
      isPinned:
        entry.dayKey !== day.dayKey &&
        Boolean(fixed?.[entry.dayKey] !== undefined),
    }))
    .filter(
      (row) => row.dayKey === day.dayKey || row.beforeCents !== row.afterCents,
    );
  const others = pairs
    .flatMap(({ entry, before, after }) =>
      before && after
        ? (compareDrafts(before.draft, after.draft)?.lines ?? [])
            .filter((line) => line.itemId !== billId)
            .map((line) => ({
              itemId: line.itemId,
              dayKey: entry.dayKey,
              on: entry.on,
              name: after.items[line.itemId]?.name ?? '',
              beforeCents: line.beforeCents,
              afterCents: line.afterCents,
            }))
        : [],
    )
    .filter((entry) => entry.name !== '');
  const own = pairs.find(({ entry }) => entry.dayKey === day.dayKey);
  const afterSum = pairs.reduce((sum, { after }) => sum + billCents(after), 0);
  const ownLines = own?.before?.draft.lines ?? [];
  const ownIndex = ownLines.findIndex((line) => line.itemId === billId);
  const earlier = (
    ownIndex === -1 ? ownLines : ownLines.slice(0, ownIndex)
  ).reduce((sum, line) => sum + line.cents, 0);
  const result: BillShareView = {
    share: { ...share, shortCents: Math.max(0, share.maxCents - afterSum) },
    rows,
    others,
    dayMoneyCents: own?.before?.draft.moneyCents ?? 0,
    availableCents:
      ownIndex === -1
        ? (own?.before?.draft.freeToSpend.cents ?? 0)
        : Math.max(0, (own?.before?.draft.moneyCents ?? 0) - earlier),
    leftBeforeCents: own?.before?.draft.freeToSpend.cents ?? 0,
    leftAfterCents: own?.after?.draft.freeToSpend.cents ?? 0,
    isRuleClean: (rule) => {
      const plan = (fundedBy: BillFundedBy) =>
        planBillPayments(
          {
            ...billInput,
            fundedBy,
            stretches: billInput.stretches?.map((stretch) => ({
              ...stretch,
              fundedBy,
            })),
            fixed: undefined,
            paired: undefined,
          },
          coming,
          horizon,
          stance,
          { today },
        );
      const spread = plan({ kind: 'suggested' });
      const oneTime = billInput.oneTimePayLineIds;
      const applicable = plan(rule)
        .map((payment, index) => ({ payment, index }))
        .filter(
          ({ payment, index }) =>
            payment.paid === null &&
            payment.dueOn >= today &&
            (spread[index]?.parts ?? []).some(
              (part) => !oneTime?.has(payLineIdOfDayKey(part.day.dayKey)),
            ),
        );
      if (
        applicable.length === 0 ||
        !applicable.every(({ payment }) => payment.parts.length === 1)
      ) {
        return false;
      }
      const ruled = layerPlan(
        { items, versions, openDays },
        {
          kind: 'versions',
          versions: withFundedBy(
            getVersionStretches<BillVersion, BillSealed>(
              versions.filter(
                (entry): entry is BillVersion => entry.kind === 'bill',
              ),
              billId,
              today,
            ),
            rule,
          ).map(
            (stretch) =>
              ({
                itemId: billId,
                kind: 'bill',
                effectiveFrom: stretch.effectiveFrom,
                effectiveUntil: stretch.effectiveUntil,
                changeId: 'what-if',
                payload: stretch.payload,
              }) as PreviewVersion,
          ),
          unpin: { billId, from: today, until: null },
        },
      );
      return applicable.every(({ payment }) => {
        if (payment.parts[0].cents === 0) return true;
        const drafted = computeDraftView(
          ruled.items,
          ruled.versions,
          stance,
          ruled.openDays,
          payment.parts[0].day.dayKey,
          today,
          inputs.heldByItem,
          inputs.waitingIds,
          inputs.settledKey,
          inputs.billProgress,
          { isCached: false, coming },
        )?.draft.lines.find((line) => line.itemId === billId);
        return drafted !== undefined && drafted.shortBy === 0;
      });
    },
  };
  return result;
}
