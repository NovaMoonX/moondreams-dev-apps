import { runHeldTransaction } from '@apps/runway/store/actions/heldTransaction';
import { doc, getDoc, getDocFromCache, updateDoc } from 'firebase/firestore';

import { db } from '@lib/firebase/config';

import { generateUuid } from '@/utils/idUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  DEFAULT_CURRENCY_CODE,
  HOLDS_ASK_LATER_DAYS,
  HOME_PIN_WORDS,
  HOME_TILE_COUNT,
  ROUTE_WORDS,
} from '@apps/runway/constants';
import { getRouteRefusal } from '@apps/runway/engine/routes';
import {
  orderPins,
  readHomePins,
  withHiddenPins,
} from '@apps/runway/utils/homePins';
import {
  NEW_PLAN_HOME_SECTIONS,
  readHomeSections,
} from '@apps/runway/utils/homeSections';
import { withPaydayStep } from '@apps/runway/utils/paydaySteps';
import type {
  CardMoveRecord,
  ClosedCard,
  HomeSectionSetting,
  RefillMark,
  RefillMarkPatch,
} from '@apps/runway/types';
import { toDayStamp, todayAsUtcDate } from '@apps/runway/engine/dates';
import {
  withCardMoveDone,
  withCardMoveRecord,
  withoutCardMoveRecord,
} from '@apps/runway/utils/cardMoveRecords';
import {
  getLevel,
  linkTrackingPeriod,
  startTrackingPeriod,
  stopTrackingPeriod,
  unlinkTrackingPeriod,
} from '@apps/runway/engine/level';
import type { SetupAnswers } from '@apps/runway/utils/setupAnswers';
import { keepSnapshots } from '@apps/runway/recap/buildRecap';
import { openJson, sealJson } from '@apps/runway/security';
import { getLedgerMark } from '@apps/runway/store/actions/closingActions';
import {
  getStartMoveId,
  type StartHoldingInput,
} from '@apps/runway/store/actions/moveActions';
import type {
  ChangeDoc,
  ChangeSealed,
  DateOnly,
  RecapSnapshot,
  HoldsPromptChoice,
  HomeSectionId,
  MoveDoc,
  PlanDoc,
  PlanSealedFields,
  RunwayEncryption,
  Stance,
  StartSealed,
  TrackingChangeSealed,
} from '@apps/runway/types';

/** Whether the plan is in this device's saved copy, so opening it needs no transaction. */
export async function isPlanCached(uid: string) {
  const snapshot = await getDocFromCache(
    doc(db, 'apps', 'runway', 'plans', uid),
  ).catch(() => null);
  return snapshot?.exists() ?? false;
}

/** Whether the plan exists, read from the server when the device has no copy: a quick read that spares waiting on the key callable. */
export async function isPlanStored(uid: string) {
  if (await isPlanCached(uid)) return true;
  const snapshot = await getDoc(doc(db, 'apps', 'runway', 'plans', uid));
  return snapshot.exists();
}

/** Creates the plan on first open and leaves an existing one alone, so two tabs opening together make one. */
export async function ensurePlan(uid: string, encryption: RunwayEncryption) {
  const planRef = doc(db, 'apps', 'runway', 'plans', uid);
  const sealed = await sealJson(
    {
      currencyCode: DEFAULT_CURRENCY_CODE,
      notifyHour: null,
      notifyTimeZone: null,
      holdsPrompt: null,
      mainAccountId: null,
      accountsPrompt: null,
      bankBackedSeenAt: null,
      horizonNudgeDismissed: null,
      homePins: null,
      homeSections: NEW_PLAN_HOME_SECTIONS,
      timeZone: null,
      moneyRoutes: null,
      cardMoves: null,
      refillMarks: null,
      setup: null,
      // A plan made now never had the old places, so it isn't told they moved.
      closedCards: [{ id: 'settingsMoved', closedAt: Date.now() }],
      seenHomeSections: [],
      askSeenAt: null,
      recapOffAt: null,
      recapSeenOn: null,
      recapSnapshots: null,
      paydaySteps: null,
    } satisfies PlanSealedFields,
    encryption,
  );

  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(planRef);
    if (snapshot.exists()) return;

    const now = Date.now();
    const plan: PlanDoc = {
      uid,
      createdAt: now,
      updatedAt: now,
      stance: 'conservative',
      startDate: null,
      trackingPeriods: [],
      dirtyFrom: null,
      notify: { needsHome: false },
      sorting: null,
      doneForYouSeenAt: null,
      spendSeenAt: null,
      walletCardAt: null,
      keyId: encryption.keyId,
      sealed,
      shareSummary: null,
    };
    transaction.set(planRef, plan);
  });
}

/** Turns "Place new charges later" on or off, stamping now so a charge from before never comes back when it is turned off. */
export async function setSortingPaused(uid: string, isPaused: boolean) {
  await updateDoc(doc(db, 'apps', 'runway', 'plans', uid), {
    sorting: { isPaused, from: Date.now() },
    updatedAt: Date.now(),
  });
}

/** Writes only the stance and when it changed, so a concurrent edit to another plan field is never overwritten. */
export async function setStance(uid: string, stance: Stance) {
  await updateDoc(doc(db, 'apps', 'runway', 'plans', uid), {
    stance,
    updatedAt: Date.now(),
  });
}

export interface NotifyPatch {
  needsHome?: boolean;
  hour?: number;
  timeZone?: string | null;
}

/** Saves the push choices: the switch in `notify` and the hour and zone re-sealed with the plan's other sealed fields, in one write that reads the plan fresh so a second device's change is kept. */
export async function setNotify(
  uid: string,
  encryption: RunwayEncryption,
  patch: NotifyPatch,
) {
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const plan = snapshot.data() as PlanDoc;
    const current: Partial<PlanSealedFields> = plan.sealed
      ? await openJson<PlanSealedFields>(plan.sealed, encryption)
      : {};
    const sealed = await sealJson(
      {
        currencyCode: current.currencyCode ?? DEFAULT_CURRENCY_CODE,
        notifyHour:
          patch.hour === undefined ? (current.notifyHour ?? null) : patch.hour,
        notifyTimeZone:
          patch.timeZone === undefined
            ? (current.notifyTimeZone ?? null)
            : patch.timeZone,
        holdsPrompt: current.holdsPrompt ?? null,
        mainAccountId: current.mainAccountId ?? null,
        accountsPrompt: current.accountsPrompt ?? null,
        bankBackedSeenAt: current.bankBackedSeenAt ?? null,
        horizonNudgeDismissed: current.horizonNudgeDismissed ?? null,
        homePins: current.homePins ?? null,
        homeSections: current.homeSections ?? null,
        timeZone: current.timeZone ?? null,
        moneyRoutes: current.moneyRoutes ?? null,
        cardMoves: current.cardMoves ?? null,
        refillMarks: current.refillMarks ?? null,
        setup: current.setup ?? null,
        closedCards: current.closedCards ?? null,
        seenHomeSections: current.seenHomeSections ?? null,
        askSeenAt: current.askSeenAt ?? null,
        recapOffAt: current.recapOffAt ?? null,
        recapSeenOn: current.recapSeenOn ?? null,
        recapSnapshots: current.recapSnapshots ?? null,
        paydaySteps: current.paydaySteps ?? null,
      } satisfies PlanSealedFields,
      encryption,
    );
    transaction.update(ref, {
      sealed,
      notify: { needsHome: patch.needsHome ?? plan.notify?.needsHome ?? false },
      updatedAt: Date.now(),
    });
  });
}

export type SealedPatch = Partial<
  Pick<
    PlanSealedFields,
    | 'holdsPrompt'
    | 'mainAccountId'
    | 'accountsPrompt'
    | 'bankBackedSeenAt'
    | 'horizonNudgeDismissed'
    | 'homePins'
    | 'homeSections'
    | 'timeZone'
    | 'moneyRoutes'
    | 'cardMoves'
    | 'refillMarks'
    | 'setup'
    | 'closedCards'
    | 'seenHomeSections'
    | 'askSeenAt'
    | 'recapOffAt'
    | 'recapSeenOn'
    | 'recapSnapshots'
    | 'paydaySteps'
  >
>;

/** The plan's sealed fields as they stand, opened. */
export async function openPlanFields(
  plan: PlanDoc,
  encryption: RunwayEncryption,
): Promise<Partial<PlanSealedFields>> {
  return plan.sealed
    ? await openJson<PlanSealedFields>(plan.sealed, encryption)
    : {};
}

/** The plan's sealed fields with one change laid over what is there, sealed again. */
export async function sealPlanFields(
  current: Partial<PlanSealedFields>,
  encryption: RunwayEncryption,
  patch: SealedPatch,
) {
  return sealJson(
    {
      currencyCode: current.currencyCode ?? DEFAULT_CURRENCY_CODE,
      notifyHour: current.notifyHour ?? null,
      notifyTimeZone: current.notifyTimeZone ?? null,
      holdsPrompt: current.holdsPrompt ?? null,
      mainAccountId: current.mainAccountId ?? null,
      accountsPrompt: current.accountsPrompt ?? null,
      bankBackedSeenAt: current.bankBackedSeenAt ?? null,
      horizonNudgeDismissed: current.horizonNudgeDismissed ?? null,
      homePins: current.homePins ?? null,
      homeSections: current.homeSections ?? null,
      timeZone: current.timeZone ?? null,
      moneyRoutes: current.moneyRoutes ?? null,
      cardMoves: current.cardMoves ?? null,
      refillMarks: current.refillMarks ?? null,
      setup: current.setup ?? null,
      closedCards: current.closedCards ?? null,
      seenHomeSections: current.seenHomeSections ?? null,
      askSeenAt: current.askSeenAt ?? null,
      recapOffAt: current.recapOffAt ?? null,
      recapSeenOn: current.recapSeenOn ?? null,
      recapSnapshots: current.recapSnapshots ?? null,
      paydaySteps: current.paydaySteps ?? null,
      ...patch,
    } satisfies PlanSealedFields,
    encryption,
  );
}

/** Re-seals the plan's sealed fields with one change, reading the plan fresh so a second device's change to another field is kept. */
async function patchSealedFields(
  uid: string,
  encryption: RunwayEncryption,
  patch: SealedPatch | ((current: Partial<PlanSealedFields>) => SealedPatch),
  isStamped = true,
) {
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const plan = snapshot.data() as PlanDoc;
    const current = await openPlanFields(plan, encryption);
    const sealed = await sealPlanFields(
      current,
      encryption,
      typeof patch === 'function' ? patch(current) : patch,
    );
    transaction.update(
      ref,
      isStamped ? { sealed, updatedAt: Date.now() } : { sealed },
    );
  });
}

const toPromptChoice = (
  answer: 'later' | 'never',
  seenIds: string[],
): HoldsPromptChoice => ({
  askAfter:
    answer === 'later'
      ? Date.now() + HOLDS_ASK_LATER_DAYS * 24 * 60 * 60 * 1000
      : null,
  isOff: answer === 'never',
  seenIds: answer === 'later' ? seenIds : null,
});

/** Saves the answer to the "where are they kept" prompt; `seenIds` are the items it asked about, so one added later asks again at once. */
export async function setHoldsPrompt(
  uid: string,
  encryption: RunwayEncryption,
  answer: 'later' | 'never',
  seenIds: string[] = [],
) {
  await patchSealedFields(uid, encryption, {
    holdsPrompt: toPromptChoice(answer, seenIds),
  });
}

/** Saves the answer to Home's "Add your accounts" offer. */
export async function setAccountsPrompt(
  uid: string,
  encryption: RunwayEncryption,
  answer: 'later' | 'never',
) {
  await patchSealedFields(uid, encryption, {
    accountsPrompt: toPromptChoice(answer, []),
  });
}

/** Records that the person read why Free to Spend now comes from their account balances. */
export async function setBankBackedSeen(
  uid: string,
  encryption: RunwayEncryption,
) {
  await patchSealedFields(uid, encryption, { bankBackedSeenAt: Date.now() });
}

export async function setAskSeen(uid: string, encryption: RunwayEncryption) {
  // Unstamped, as is every write below: no figure is worked out from what was seen.
  await patchSealedFields(uid, encryption, { askSeenAt: Date.now() }, false);
}

export async function setRecapOn(
  uid: string,
  encryption: RunwayEncryption,
  isOn: boolean,
) {
  await patchSealedFields(
    uid,
    encryption,
    { recapOffAt: isOn ? null : Date.now() },
    false,
  );
}

export async function keepRecap(
  uid: string,
  encryption: RunwayEncryption,
  snapshot: RecapSnapshot,
  seenOn: DateOnly | null,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      recapSnapshots: keepSnapshots(current.recapSnapshots ?? [], snapshot),
      ...(seenOn === null ? {} : { recapSeenOn: seenOn }),
    }),
    false,
  );
}

/** Tells the server which zone the phone is in, so it reads a day's start where the person is. */
export async function setPlanTimeZone(
  uid: string,
  encryption: RunwayEncryption,
  timeZone: string,
) {
  // Unstamped: the server's figures are checked against `updatedAt`, and a zone changes only which day is
  // today, which they carry themselves, so two devices in different zones never void each other's.
  await patchSealedFields(uid, encryption, { timeZone }, false);
}

/** Closes Home cards, or reopens them, over what the plan holds now. */
export async function setClosedCards(
  uid: string,
  encryption: RunwayEncryption,
  change: (current: ClosedCard[]) => ClosedCard[],
) {
  // Unstamped: no figure is worked out from them.
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({ closedCards: change(current.closedCards ?? []) }),
    false,
  );
}

/** Records the step reached for each income day, never moving one back. */
export async function savePaydayStep(
  uid: string,
  encryption: RunwayEncryption,
  dayKeys: readonly string[],
  step: number,
) {
  // Unstamped: no figure is worked out from it.
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      paydaySteps: withPaydayStep(
        current.paydaySteps ?? [],
        dayKeys,
        step,
        Date.now(),
      ),
    }),
    false,
  );
}

/** Adds to the Home sections whose content the person has been shown. */
export async function markHomeSectionsSeen(
  uid: string,
  encryption: RunwayEncryption,
  ids: readonly HomeSectionId[],
) {
  // Unstamped: no figure is worked out from them.
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      seenHomeSections: Array.from(
        new Set([...(current.seenHomeSections ?? []), ...ids]),
      ),
    }),
    false,
  );
}

/** Saves the first-run setup's answers, built over what the plan holds at the moment of writing. */
export async function setSetupAnswers(
  uid: string,
  encryption: RunwayEncryption,
  toSetup: (saved: unknown) => SetupAnswers,
) {
  // Unstamped: no figure is worked out from them, so a save never voids the server's.
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({ setup: toSetup(current.setup) }),
    false,
  );
}

/** Stops asking about Horizon for one goal at its current target date; a changed date asks again. Reads the plan fresh so another goal's answer is kept. */
export async function dismissHorizonNudge(
  uid: string,
  encryption: RunwayEncryption,
  goalId: string,
  targetDate: DateOnly,
) {
  const ref = doc(db, 'apps', 'runway', 'plans', uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const plan = snapshot.data() as PlanDoc;
    const current: Partial<PlanSealedFields> = plan.sealed
      ? await openJson<PlanSealedFields>(plan.sealed, encryption)
      : {};
    const sealed = await sealJson(
      {
        currencyCode: current.currencyCode ?? DEFAULT_CURRENCY_CODE,
        notifyHour: current.notifyHour ?? null,
        notifyTimeZone: current.notifyTimeZone ?? null,
        holdsPrompt: current.holdsPrompt ?? null,
        mainAccountId: current.mainAccountId ?? null,
        accountsPrompt: current.accountsPrompt ?? null,
        bankBackedSeenAt: current.bankBackedSeenAt ?? null,
        horizonNudgeDismissed: {
          ...(current.horizonNudgeDismissed ?? {}),
          [goalId]: targetDate,
        },
        homePins: current.homePins ?? null,
        homeSections: current.homeSections ?? null,
        timeZone: current.timeZone ?? null,
        moneyRoutes: current.moneyRoutes ?? null,
        cardMoves: current.cardMoves ?? null,
        refillMarks: current.refillMarks ?? null,
        setup: current.setup ?? null,
        closedCards: current.closedCards ?? null,
        seenHomeSections: current.seenHomeSections ?? null,
        askSeenAt: current.askSeenAt ?? null,
        recapOffAt: current.recapOffAt ?? null,
        recapSeenOn: current.recapSeenOn ?? null,
        recapSnapshots: current.recapSnapshots ?? null,
        paydaySteps: current.paydaySteps ?? null,
      } satisfies PlanSealedFields,
      encryption,
    );
    transaction.update(ref, { sealed, updatedAt: Date.now() });
  });
}

/** Pins an envelope to Home's next free tile, or unpins it; reads the plan fresh so another device's pins are kept, and refuses a pin past the cap. */
export async function setHomePin(
  uid: string,
  encryption: RunwayEncryption,
  itemId: string,
  isPinned: boolean,
  liveIds: string[],
) {
  const written: { pins: string[] } = { pins: [] };
  await patchSealedFields(uid, encryption, (current) => {
    const saved = current.homePins ?? null;
    const pins = readHomePins(saved, liveIds);
    const save = (next: string[]) => {
      written.pins = withHiddenPins(next, saved, liveIds);
      return { homePins: written.pins };
    };
    if (!isPinned) return save(pins.filter((id) => id !== itemId));
    if (pins.includes(itemId)) return save(pins);
    if (pins.length >= HOME_TILE_COUNT) throw new Error(HOME_PIN_WORDS.full);
    return save([...pins, itemId]);
  });
  return written.pins;
}

/** Saves the pinned envelopes in a new order and returns the saved list; a pin another device added or removed meanwhile keeps its change. */
export async function setHomePinOrder(
  uid: string,
  encryption: RunwayEncryption,
  order: string[],
  liveIds: string[],
) {
  const written: { pins: string[] } = { pins: [] };
  await patchSealedFields(uid, encryption, (current) => {
    const saved = current.homePins ?? null;
    written.pins = withHiddenPins(
      orderPins(readHomePins(saved, liveIds), order),
      saved,
      liveIds,
    );
    return { homePins: written.pins };
  });
  return written.pins;
}

/** Saves Home's sections after a change applied to what the plan holds now, so another device's change to them is kept; returns what was saved. */
export async function setHomeSections(
  uid: string,
  encryption: RunwayEncryption,
  change: (current: HomeSectionSetting[]) => HomeSectionSetting[],
) {
  const written: { sections: HomeSectionSetting[] } = { sections: [] };
  await patchSealedFields(uid, encryption, (current) => {
    written.sections = change(readHomeSections(current.homeSections ?? null));
    return { homeSections: written.sections };
  });
  return written.sections;
}

/** Keeps the days envelopes were last seen at their limit or under their start-again level, merged into what is saved so another device's newer day stays; not stamped, since no figure changes. */
export async function keepRefillMarks(
  uid: string,
  encryption: RunwayEncryption,
  patch: RefillMarkPatch,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => {
      const saved = Object.fromEntries(
        Object.entries(current.refillMarks ?? {}).filter(
          ([id]) => !patch.drop.includes(id),
        ),
      );
      const merged = Object.entries(patch.set).reduce<
        Record<string, RefillMark>
      >((marks, [id, mark]) => {
        const was = marks[id];
        const isKept =
          was !== undefined && was.on > mark.on && !patch.replace.includes(id);
        return isKept ? marks : { ...marks, [id]: mark };
      }, saved);
      return {
        refillMarks: Object.keys(merged).length === 0 ? null : merged,
      };
    },
    false,
  );
}

/** Adds a route between two of the person's own accounts; reads the plan fresh so another device's routes are kept, and refuses a route to itself or a repeat. */
export async function addMoneyRoute(
  uid: string,
  encryption: RunwayEncryption,
  fromAccountId: string,
  toAccountId: string,
) {
  // Unstamped: routes feed no figure, only a payday's transfer list.
  await patchSealedFields(
    uid,
    encryption,
    (current) => {
      const saved = current.moneyRoutes ?? [];
      const refusal = getRouteRefusal(saved, fromAccountId, toAccountId);
      if (refusal !== null) throw new Error(ROUTE_WORDS.refusals[refusal]);
      return { moneyRoutes: [...saved, { fromAccountId, toAccountId }] };
    },
    false,
  );
}

/** Removes one route; a route already gone is left as it is. */
export async function removeMoneyRoute(
  uid: string,
  encryption: RunwayEncryption,
  fromAccountId: string,
  toAccountId: string,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      moneyRoutes: (current.moneyRoutes ?? []).filter(
        (route) =>
          route.fromAccountId !== fromAccountId ||
          route.toAccountId !== toAccountId,
      ),
    }),
    false,
  );
}

const planPath = (uid: string) => doc(db, 'apps', 'runway', 'plans', uid);
const subPath = (uid: string, collectionName: string, id: string) =>
  doc(db, 'apps', 'runway', 'plans', uid, collectionName, id);

const STALE_MESSAGE =
  'This plan changed on another device. Open Settings again to see where it stands.';

/** One `trackingChange` move and one `levelMove` change, sealed, for a transition on `date`. */
async function sealTrackingRecords(
  encryption: RunwayEncryption,
  direction: TrackingChangeSealed['direction'],
  date: DateOnly,
) {
  const summary =
    direction === 'up'
      ? `Started tracking from ${formatDateOrdinalUTC(date)}.`
      : `Stopped tracking after ${formatDateOrdinalUTC(date)}.`;
  const [moveSealed, changeSealed] = await Promise.all([
    sealJson({ direction } satisfies TrackingChangeSealed, encryption),
    sealJson({ summary } satisfies ChangeSealed, encryption),
  ]);
  const result = { moveSealed, changeSealed };
  return result;
}

const getTrackingMoveId = (date: DateOnly, createdAt: number) =>
  `tracking_${toDayStamp(date)}_${createdAt}`;

/**
 * Turns tracking on from `startDate`: a new period, the starting amounts as of that day, a `trackingChange`
 * move and a `levelMove` change, in one transaction that reads the plan fresh. A device whose plan still
 * shows Plan after another one moved up is refused with a readable message.
 */
export async function moveToTrack(
  uid: string,
  encryption: RunwayEncryption,
  startDate: DateOnly,
  holdings: readonly StartHoldingInput[],
): Promise<void> {
  const now = Date.now();
  const changeId = generateUuid();
  const { moveSealed, changeSealed } = await sealTrackingRecords(
    encryption,
    'up',
    startDate,
  );
  const sealedHoldings = await Promise.all(
    holdings.map((entry) =>
      sealJson(
        {
          amountCents: entry.amountCents,
          holding: entry.holding,
        } satisfies StartSealed,
        encryption,
      ),
    ),
  );
  const ref = planPath(uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const plan = snapshot.data() as PlanDoc;
    const periods = plan.trackingPeriods ?? [];
    const next = startTrackingPeriod(periods, startDate);
    if ('error' in next) throw new Error(next.error);

    const before = plan.startDate ?? null;
    const mark = getLedgerMark(
      plan,
      before === startDate ? [] : [before, startDate],
    );
    transaction.update(ref, {
      trackingPeriods: next.periods,
      startDate,
      updatedAt: now,
      ...mark,
    });
    const moveId = getTrackingMoveId(startDate, now);
    transaction.set(subPath(uid, 'moves', moveId), {
      id: moveId,
      kind: 'trackingChange',
      date: startDate,
      refId: null,
      reversesMoveId: null,
      createdAt: now,
      sealed: moveSealed,
    } satisfies MoveDoc);
    holdings.forEach((entry, index) => {
      const id = getStartMoveId(entry.refId, now);
      transaction.set(subPath(uid, 'moves', id), {
        id,
        kind: 'start',
        date: startDate,
        refId: entry.refId,
        reversesMoveId: null,
        createdAt: now,
        sealed: sealedHoldings[index],
      } satisfies MoveDoc);
    });
    transaction.set(subPath(uid, 'changes', changeId), {
      id: changeId,
      kind: 'levelMove',
      createdAt: now,
      effectiveFrom: startDate,
      itemIds: [],
      sealed: changeSealed,
    } satisfies ChangeDoc);
  });
}

/**
 * Turns tracking off after `stopDate`: the open period gets its end, with a `trackingChange` move and a
 * `levelMove` change. Nothing is deleted, so every period, purchase and starting amount stays in history.
 */
export async function moveToPlan(
  uid: string,
  encryption: RunwayEncryption,
  stopDate: DateOnly,
): Promise<void> {
  const now = Date.now();
  const changeId = generateUuid();
  const { moveSealed, changeSealed } = await sealTrackingRecords(
    encryption,
    'down',
    stopDate,
  );
  const ref = planPath(uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const periods = (snapshot.data() as PlanDoc).trackingPeriods ?? [];
    const next = stopTrackingPeriod(periods, stopDate);
    if ('error' in next) throw new Error(next.error);

    transaction.update(ref, { trackingPeriods: next.periods, updatedAt: now });
    const moveId = getTrackingMoveId(stopDate, now);
    transaction.set(subPath(uid, 'moves', moveId), {
      id: moveId,
      kind: 'trackingChange',
      date: stopDate,
      refId: null,
      reversesMoveId: null,
      createdAt: now,
      sealed: moveSealed,
    } satisfies MoveDoc);
    transaction.set(subPath(uid, 'changes', changeId), {
      id: changeId,
      kind: 'levelMove',
      createdAt: now,
      effectiveFrom: stopDate,
      itemIds: [],
      sealed: changeSealed,
    } satisfies ChangeDoc);
  });
}

/** Moves Track up to Link from `linkDate` in one transaction, writing the period's link day and a `levelMove` change; a plan already at Link is left alone. */
export async function moveToLink(
  uid: string,
  encryption: RunwayEncryption,
  linkDate: DateOnly,
): Promise<void> {
  const now = Date.now();
  const changeId = generateUuid();
  const changeSealed = await sealJson(
    {
      summary: `Linked a bank from ${formatDateOrdinalUTC(linkDate)}.`,
    } satisfies ChangeSealed,
    encryption,
  );
  const ref = planPath(uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const periods = (snapshot.data() as PlanDoc).trackingPeriods ?? [];
    if (getLevel(periods) === 'link') return;
    const next = linkTrackingPeriod(periods, linkDate);
    if ('error' in next) throw new Error(next.error);

    transaction.update(ref, { trackingPeriods: next.periods, updatedAt: now });
    transaction.set(subPath(uid, 'changes', changeId), {
      id: changeId,
      kind: 'levelMove',
      createdAt: now,
      effectiveFrom: null,
      itemIds: [],
      sealed: changeSealed,
    } satisfies ChangeDoc);
  });
}

/** Records an unlink in the change log; when it was the last bank and the plan is at Link, also moves it down to Track in the same transaction (a `levelMove`). */
export async function recordUnlink(
  uid: string,
  encryption: RunwayEncryption,
  institutionNames: string,
  isLastBank: boolean,
): Promise<void> {
  const now = Date.now();
  const changeId = generateUuid();
  const changeSealed = await sealJson(
    {
      summary: `Unlinked ${institutionNames}; new purchases stop. What came in stays.`,
    } satisfies ChangeSealed,
    encryption,
  );
  const ref = planPath(uid);
  await runHeldTransaction(uid, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error(STALE_MESSAGE);
    const periods = (snapshot.data() as PlanDoc).trackingPeriods ?? [];
    const isMovingDown = isLastBank && getLevel(periods) === 'link';
    if (isMovingDown) {
      const next = unlinkTrackingPeriod(periods);
      if ('error' in next) throw new Error(next.error);
      transaction.update(ref, {
        trackingPeriods: next.periods,
        updatedAt: now,
      });
    }
    transaction.set(subPath(uid, 'changes', changeId), {
      id: changeId,
      kind: isMovingDown ? 'levelMove' : 'accountChange',
      createdAt: now,
      effectiveFrom: null,
      itemIds: [],
      sealed: changeSealed,
    } satisfies ChangeDoc);
  });
}

/** Records money the person moved toward a card's due day; reads the plan fresh so another device's records are kept. Unstamped: no figure reads it. */
export async function addCardMoveRecord(
  uid: string,
  encryption: RunwayEncryption,
  record: CardMoveRecord,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      cardMoves: withCardMoveRecord(
        current.cardMoves ?? null,
        record,
        todayAsUtcDate(),
      ),
    }),
    false,
  );
}

/** Takes one recorded move back; one already gone is left as it is. */
export async function removeCardMoveRecord(
  uid: string,
  encryption: RunwayEncryption,
  recordId: string,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      cardMoves: withoutCardMoveRecord(
        current.cardMoves ?? null,
        recordId,
        todayAsUtcDate(),
      ),
    }),
    false,
  );
}

/** Marks a card's due day as needing no more asking about on Home, or asks again. */
export async function setCardMoveDone(
  uid: string,
  encryption: RunwayEncryption,
  cardId: string,
  dueOn: number,
  isDone: boolean,
) {
  await patchSealedFields(
    uid,
    encryption,
    (current) => ({
      cardMoves: withCardMoveDone(
        current.cardMoves ?? null,
        cardId,
        dueOn,
        isDone,
        todayAsUtcDate(),
      ),
    }),
    false,
  );
}
