import { useMemo, useState } from 'react';
import { useStore } from 'react-redux';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { formatCentsShort } from '@/utils/moneyUtils';
import { useAppSelector, type RootState } from '@/store';
import { getVersionStretches, isSameValue } from '@apps/runway/engine/resolve';
import { CHANGE_GIVES_WORDS } from '@apps/runway/constants';
import type { ChangeSpan } from '@apps/runway/utils/fromWhen';
import {
  previewChangeSteps,
  walkedInputSteps,
  walkLayeredSteps,
  previewGoalReach,
  previewStanding,
  type PreviewChange,
  type PreviewDay,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectGoals,
  selectEnvelopes,
  selectBills,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  runSliced,
  useSettledReading,
  useSettledValue,
} from '@apps/runway/hooks/useSettledReading';
import { useChangedItems } from '@apps/runway/hooks/useChangedItems';
import { describeGives, nameShort } from '@apps/runway/utils/describeChange';
import type {
  Cents,
  EnvelopeSealed,
  GoalSealed,
  ItemKind,
  OpenVersion,
} from '@apps/runway/types';
import { isSavingFor } from '@apps/runway/engine/pace';
import {
  planSideStretches,
  splitShortPlaces,
  suggestByPriority,
  splitTakes,
} from '@apps/runway/utils/setAmounts';

export type GoalPick = 'wait' | 'pause';

export interface SideEdit {
  itemId: string;
  kind: 'envelope' | 'goal';
  name: string;
  /** The item as it stands, and as it will, on the day the change starts. */
  current: EnvelopeSealed | GoalSealed;
  candidate: EnvelopeSealed | GoalSealed;
}

export interface ElsewherePlace {
  id: string;
  name: string;
  hasCents: Cents;
  floor: Cents;
  suggestedCents: Cents;
  isEssential: boolean;
}

interface Picks {
  /** What is being changed, without its dates; the picks lapse when it changes. */
  key: string | null;
  takes: Record<string, Cents>;
  goals: Record<string, GoalPick>;
}

const NONE: Picks = { key: null, takes: {}, goals: {} };

interface UseChangeChoicesArgs {
  itemId: string;
  kind: ItemKind;
  baseJson: string | null;
  /** The edited item as the form has it, or null while it is unfinished. */
  changeKey: string | null;
  span: ChangeSpan | null;
  today: number;
}

/** What the person says about where a change's money comes from, as further item changes layered into the preview and written with it. */
const NO_PAYS: PreviewDay[] = [];

export function useChangeChoices({
  itemId,
  kind,
  baseJson,
  changeKey,
  span,
  today,
}: UseChangeChoicesArgs) {
  const store = useStore<RootState>();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const changedItems = useChangedItems(today);
  const [picks, setPicks] = useState<Picks>(NONE);
  const active = picks.key === changeKey ? picks : NONE;
  const versions = useAppSelector((state) => state.runway.versions);

  const { isHidden } = useValuesHidden();
  const settledJson = useSettledValue(baseJson);
  const ledger = useAppSelector((state) => state.runway);
  const readBase = useMemo(
    () =>
      settledJson === null || span?.kind !== 'version'
        ? null
        : async (pause: () => Promise<void>) => {
            const state = { ...store.getState(), runway: ledger };
            const change = JSON.parse(settledJson) as PreviewChange;
            const inputs = await runSliced(
              walkedInputSteps(state, today, change),
              pause,
            );
            const pays = await runSliced(
              previewChangeSteps(inputs, change),
              pause,
            );
            if (isHidden) return { pays, standing: undefined };
            await pause();
            return { pays, standing: previewStanding(state, today, change) };
          },
    [settledJson, span?.kind, ledger, isHidden, store, today],
  );
  const base = useSettledReading(readBase);
  const basePays = base.last?.pays ?? NO_PAYS;
  const standing = base.last?.standing;

  /** The first pay the change moves, the one the places are read on. */
  const findFirstPay = () =>
    basePays.find(
      ({ effect }) =>
        effect.moneyBeforeCents !== effect.moneyAfterCents ||
        effect.lines.some((line) => line.itemId === itemId),
    ) ??
    basePays.find(({ effect }) =>
      effect.shortened.some((line) => line.itemId === itemId),
    );

  /** The places that get a set amount on every pay, with what the change takes from each. */
  const listElsewhere = (
    shortCents = 0,
  ): {
    need: Cents;
    places: ElsewherePlace[];
    leftOut: string[];
  } => {
    const none = { need: 0, places: [], leftOut: [] };
    if (baseJson === null || span?.kind !== 'version') return none;
    const first = findFirstPay();
    if (!first) return none;
    const sum = (id: string, field: 'beforeCents' | 'afterCents') =>
      first.effect.lines
        .filter((line) => line.itemId === id)
        .reduce((total, line) => total + line[field], 0);
    const short = [...first.effect.lines, ...first.effect.shortened]
      .filter((line) => line.itemId === itemId)
      .reduce(
        (total, line) =>
          total +
          Math.max(
            0,
            (line.afterShortCents ?? 0) - (line.beforeShortCents ?? 0),
          ),
        0,
      );
    // Free to Spend takes its part of a smaller pay, which leaves that much less to find.
    const given =
      kind === 'payLine'
        ? first.effect.moneyBeforeCents -
          first.effect.moneyAfterCents -
          Math.max(
            0,
            first.effect.freeBeforeCents - first.effect.freeAfterCents,
          )
        : sum(itemId, 'afterCents') - sum(itemId, 'beforeCents') + short;
    const need = shortCents > 0 ? shortCents : given;
    const listed = [
      ...envelopes,
      ...goals.filter(({ version }) => isSavingFor(version.payload)),
    ].flatMap(({ item, version }) => {
      // The amount planned on the day the change starts, not today's.
      const { funding, name, priority, orderIndex } =
        getVersionStretches<
          (typeof versions)[number] & { payload: EnvelopeSealed },
          EnvelopeSealed
        >(
          versions as readonly ((typeof versions)[number] & {
            payload: EnvelopeSealed;
          })[],
          item.id,
          span.effectiveFrom,
        )[0]?.payload ?? version.payload;
      // Against a shortfall, only money the change still leaves a place can cover it.
      const isLeftByChange =
        shortCents > 0 &&
        first.effect.lines.some((line) => line.itemId === item.id);
      return item.id === itemId ||
        funding.cadence.kind !== 'everyIncomeDay' ||
        funding.amount.kind !== 'exact' ||
        funding.amount.cents <= 0
        ? []
        : [
            {
              id: item.id,
              name,
              hasCents: funding.amount.cents,
              plannedCents: funding.amount.cents,
              givenCents: isLeftByChange
                ? sum(item.id, 'afterCents')
                : (first.givenBefore[item.id] ?? 0),
              floor: 0,
              priority,
              orderIndex,
              isEssential: priority === 'must',
            },
          ];
    });
    const { offered, leftOut } = splitShortPlaces(listed);
    const suggested = suggestByPriority(offered, need);
    return {
      need: Math.max(0, need),
      places: offered.map((place) => ({
        ...place,
        suggestedCents: suggested[place.id] ?? 0,
      })),
      leftOut,
    };
  };

  const elsewhere = listElsewhere();
  const isAsking = !isHidden && elsewhere.need > 0;
  // The span is rebuilt each render, so the slow reading depends on its parts.
  const isVersion = span?.kind === 'version';
  const takeFrom = span?.kind === 'version' ? span.effectiveFrom : null;
  const takeUntil = span?.kind === 'version' ? span.effectiveUntil : null;
  const shortReading = useMemo(
    () =>
      !isAsking || settledJson === null || !isVersion || takeFrom === null
        ? null
        : describeGives({
            pays: basePays,
            items: changedItems,
            subject: kind === 'payLine' ? null : { itemId, name: '' },
            scope: { kind: 'onward' },
            isHidden: false,
            takeSpan: {
              effectiveFrom: takeFrom,
              effectiveUntil: takeUntil,
            },
            standing,
          }),
    [
      isAsking,
      settledJson,
      isVersion,
      takeFrom,
      takeUntil,
      basePays,
      standing,
      changedItems,
      kind,
      itemId,
    ],
  );
  // Money due before any pay can carry it has no take to offer.
  const isNoTake =
    shortReading !== null &&
    shortReading.shortCents > 0 &&
    shortReading.takeCents === 0;
  const findName = (id: string) =>
    [...envelopes, ...goals].find(({ item }) => item.id === id)?.version.payload
      .name;
  const billName = (id: string) =>
    selectBills(store.getState(), today).find(({ item }) => item.id === id)
      ?.version.payload.name;
  const dueNow = shortReading?.dueNow
    ? {
        cents: shortReading.dueNow.cents,
        name:
          billName(shortReading.dueNow.itemId) ??
          CHANGE_GIVES_WORDS.removedItem,
        isAll: isNoTake,
      }
    : null;

  const askElsewhere = () => {
    const listed = listElsewhere(shortReading?.takeCents);
    const isForBill = (shortReading?.billTakeCents ?? 0) > 0;
    const takeBillId = shortReading?.billTakeItemId ?? null;
    const takeBill = takeBillId === null ? undefined : billName(takeBillId);
    const changedName =
      kind === 'payLine' ? undefined : (findName(itemId) ?? billName(itemId));
    const later = shortReading?.laterTakeCents ?? null;
    const shortNames = shortReading?.shortNames ?? [];
    const coverCents = shortReading?.coverCents ?? 0;
    return {
      ...listed,
      titleCents: coverCents > 0 ? coverCents : listed.need,
      name:
        shortNames.length > 0
          ? nameShort(shortNames)
          : isForBill
            ? takeBill
            : changedName,
      lead: isForBill
        ? CHANGE_GIVES_WORDS.coversNext(
            takeBill,
            later === null ? null : formatCentsShort(later),
          )
        : null,
    };
  };

  // A take the new dates leave no room for is kept, but not written.
  const { applying: takes, lapsedIds } = splitTakes(
    active.takes,
    elsewhere.need,
    elsewhere.places,
  );

  const planSide = (
    edit: Pick<SideEdit, 'itemId'>,
    stored: readonly OpenVersion[],
    bounds: { effectiveFrom: number; effectiveUntil: number | null },
    pick: { takeCents: Cents; isPaused: boolean },
  ) => planSideStretches(stored, edit.itemId, bounds, pick);

  const getSideEdits = (
    taken: Record<string, Cents>,
    paused: readonly string[],
  ) =>
    span?.kind !== 'version'
      ? []
      : [...new Set([...Object.keys(taken), ...paused])].flatMap((id) => {
          const pick = {
            takeCents: taken[id] ?? 0,
            isPaused: paused.includes(id),
          };
          const plan = planSide({ itemId: id }, versions, span, pick);
          const goal = goals.find(({ item }) => item.id === id);
          return plan === null ||
            plan.before.length === 0 ||
            isSameValue(plan.before, plan.written)
            ? []
            : [
                {
                  itemId: id,
                  kind: goal ? ('goal' as const) : ('envelope' as const),
                  name: plan.before[0].payload.name,
                  current: plan.before[0].payload,
                  candidate: plan.written[0].payload,
                  pick,
                  stretches: plan.written,
                },
              ];
        });

  const merge = (edits: ReturnType<typeof getSideEdits>) => {
    if (baseJson === null || edits.length === 0 || span?.kind !== 'version')
      return baseJson;
    const base = JSON.parse(baseJson) as PreviewChange;
    if (base.kind !== 'versions') return baseJson;
    const added = edits.flatMap((edit) =>
      edit.stretches.map(
        (stretch) =>
          ({
            itemId: edit.itemId,
            kind: edit.kind,
            effectiveFrom: stretch.effectiveFrom,
            effectiveUntil: stretch.effectiveUntil,
            changeId: 'what-if',
            payload: stretch.payload,
          }) as PreviewVersion,
      ),
    );
    const merged: PreviewChange = {
      ...base,
      versions: [...base.versions, ...added],
    };
    return JSON.stringify(merged);
  };
  // A goal the person's own takes keep whole is no longer asked about; a paused one still is.
  const takeEdits = getSideEdits(takes, []);
  const takenJson = takeEdits.length === 0 ? null : merge(takeEdits);
  const settledTaken = useSettledValue(takenJson);
  const readTaken = useMemo(
    () =>
      settledTaken === null
        ? null
        : async (pause: () => Promise<void>) => {
            const state = { ...store.getState(), runway: ledger };
            const change = JSON.parse(settledTaken) as PreviewChange;
            const inputs = await runSliced(
              walkedInputSteps(state, today, change),
              pause,
            );
            return runSliced(previewChangeSteps(inputs, change), pause);
          },
    [settledTaken, ledger, store, today],
  );
  const taken = useSettledReading(readTaken);
  const takenPays = taken.last;
  const applied =
    span?.kind !== 'version'
      ? null
      : describeGives({
          pays: takenPays ?? basePays,
          items: changedItems,
          subject: kind === 'payLine' ? null : { itemId, name: '' },
          scope: { kind: 'onward' },
          isHidden: false,
        });
  const behind = kind !== 'payLine' ? [] : (applied?.goalsBehind ?? []);

  const reachJson = behind.length === 0 ? null : (settledTaken ?? merge([]));
  const readReach = useMemo(
    () =>
      reachJson === null
        ? null
        : async (pause: () => Promise<void>) => {
            const state = { ...store.getState(), runway: ledger };
            const change = JSON.parse(reachJson) as PreviewChange;
            await runSliced(walkLayeredSteps(state, today, change), pause);
            await pause();
            return previewGoalReach(state, today, change);
          },
    [reachJson, ledger, store, today],
  );
  const reach = useSettledReading(readReach);
  const goalsBehind = isHidden
    ? []
    : behind.map((goal) => ({
        ...goal,
        reachesOn:
          reach.value === null ? undefined : (reach.value[goal.itemId] ?? null),
      }));
  const answered = Object.entries(active.goals);
  const isBehind = (id: string) => behind.some((goal) => goal.itemId === id);
  const sideEdits = getSideEdits(
    takes,
    answered.flatMap(([id, pick]) =>
      pick === 'pause' && isBehind(id) ? [id] : [],
    ),
  );
  const getMergedJson = () => merge(sideEdits);

  const nameOf = (id: string) => findName(id) ?? CHANGE_GIVES_WORDS.removedItem;
  const lapsed = [
    ...lapsedIds,
    ...answered.map(([id]) => id).filter((id) => !isBehind(id)),
  ];

  const waiting = goalsBehind.find(({ itemId: id }) => !active.goals[id]);
  const blocker = waiting ? CHANGE_GIVES_WORDS.pickGoal(waiting.name) : null;

  return {
    goalsBehind,
    cantGetOn: applied?.cantGetOn ?? null,
    /** The pays the answers and the save button are read from are not worked out yet. */
    isWorking:
      (baseJson !== null && settledJson !== baseJson) ||
      (takenJson !== null && settledTaken !== takenJson) ||
      base.isPending ||
      taken.isPending,
    error: base.error ?? taken.error,
    retry: () => {
      base.retry();
      taken.retry();
    },
    goalPicks: active.goals,
    takes,
    lapsedNames: [...new Set(lapsed)].map(nameOf),
    elsewhere,
    isTakeOffered: isAsking && !isNoTake && elsewhere.places.length > 0,
    dueNow: isHidden ? null : dueNow,
    coverCents: shortReading?.coverCents ?? 0,
    askElsewhere,
    sideEdits,
    planSide,
    getMergedJson,
    blocker,
    letAllWait: () =>
      setPicks({
        ...active,
        key: changeKey,
        goals: {
          ...active.goals,
          ...Object.fromEntries(
            goalsBehind
              .filter((goal) => !active.goals[goal.itemId])
              .map((goal) => [goal.itemId, 'wait' as const]),
          ),
        },
      }),
    pickGoal: (id: string, pick: GoalPick) =>
      setPicks({
        ...active,
        key: changeKey,
        goals: { ...active.goals, [id]: pick },
      }),
    setTakes: (takes: Record<string, Cents>) =>
      setPicks({ ...active, key: changeKey, takes }),
  };
}

export type ChangeChoices = ReturnType<typeof useChangeChoices>;
