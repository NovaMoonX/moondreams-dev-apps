import { useDeferredValue, useMemo, useState } from 'react';
import { useStore } from 'react-redux';

import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector, type RootState } from '@/store';
import { isSameValue, planStretches } from '@apps/runway/engine/resolve';
import { CHANGE_GIVES_WORDS } from '@apps/runway/constants';
import type { ChangeSpan } from '@apps/runway/utils/fromWhen';
import {
  getPreviewInputs,
  previewChange,
  type PreviewChange,
  type PreviewDay,
  type PreviewVersion,
} from '@apps/runway/store/selectors/previewSelectors';
import {
  selectGoals,
  selectEnvelopes,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useChangedItems } from '@apps/runway/hooks/useChangedItems';
import { describeGives } from '@apps/runway/utils/describeChange';
import type {
  Cents,
  EnvelopeSealed,
  GoalSealed,
  ItemKind,
  OpenVersion,
} from '@apps/runway/types';
import { isSavingFor } from '@apps/runway/engine/pace';
import { lowerByTake, splitShortPlaces } from '@apps/runway/utils/setAmounts';

export type GoalPick = 'wait' | 'pause';

export interface SideEdit {
  itemId: string;
  kind: 'envelope' | 'goal';
  name: string;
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
  /** The change these picks were made for; they lapse when it changes. */
  key: string | null;
  takes: Record<string, Cents>;
  goals: Record<string, GoalPick>;
}

const NONE: Picks = { key: null, takes: {}, goals: {} };

interface UseChangeChoicesArgs {
  itemId: string;
  kind: ItemKind;
  baseJson: string | null;
  span: ChangeSpan | null;
  today: number;
}

/** What the person says about where a change's money comes from, as further item changes layered into the preview and written with it. */
export function useChangeChoices({
  itemId,
  kind,
  baseJson,
  span,
  today,
}: UseChangeChoicesArgs) {
  const store = useStore<RootState>();
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const changedItems = useChangedItems(today);
  const [picks, setPicks] = useState<Picks>(NONE);
  const active = picks.key === baseJson ? picks : NONE;

  const { isHidden } = useValuesHidden();
  const settledJson = useDeferredValue(baseJson);
  const basePays = useMemo<PreviewDay[]>(
    () =>
      settledJson === null || span?.kind !== 'version'
        ? []
        : previewChange(
            getPreviewInputs(store.getState(), today),
            JSON.parse(settledJson) as PreviewChange,
          ),
    [settledJson, span?.kind, store, today],
  );

  /** The first pay the change moves, the one the places are read on. */
  const findFirstPay = () =>
    basePays.find(
      ({ effect }) =>
        effect.moneyBeforeCents !== effect.moneyAfterCents ||
        effect.lines.some((line) => line.itemId === itemId),
    );

  const toSideEdit = (id: string): SideEdit | null => {
    const envelope = envelopes.find(({ item }) => item.id === id);
    const goal = goals.find(({ item }) => item.id === id);
    const current = (envelope ?? goal)?.version.payload;
    if (!current) return null;
    const take = active.takes[id] ?? 0;
    const { amount } = current.funding;
    const reduced =
      take > 0 && amount.kind === 'exact'
        ? {
            ...current,
            funding: {
              ...current.funding,
              amount: {
                kind: 'exact' as const,
                cents: lowerByTake(amount.cents, take),
              },
            },
          }
        : current;
    const candidate =
      active.goals[id] === 'pause'
        ? { ...(reduced as GoalSealed), state: 'paused' as const }
        : reduced;
    return isSameValue(candidate, current)
      ? null
      : {
          itemId: id,
          kind: goal ? 'goal' : 'envelope',
          name: current.name,
          current,
          candidate,
        };
  };
  const getSideEdits = (ids: readonly string[]) =>
    span?.kind !== 'version'
      ? []
      : [...new Set(ids)].flatMap((id) => toSideEdit(id) ?? []);
  const sideEdits = getSideEdits([
    ...Object.keys(active.takes),
    ...Object.keys(active.goals),
  ]);

  const planSide = (
    edit: SideEdit,
    versions: readonly OpenVersion[],
    bounds: { effectiveFrom: number; effectiveUntil: number | null },
  ) =>
    planStretches(
      versions as readonly (OpenVersion & {
        payload: EnvelopeSealed | GoalSealed;
      })[],
      edit.itemId,
      bounds,
      edit.current,
      edit.candidate,
    ).written;

  const merge = (
    edits: readonly SideEdit[],
    versions: readonly OpenVersion[],
  ) => {
    if (baseJson === null || edits.length === 0 || span?.kind !== 'version')
      return baseJson;
    const base = JSON.parse(baseJson) as PreviewChange;
    if (base.kind !== 'versions') return baseJson;
    const added = edits.flatMap((edit) =>
      planSide(edit, versions, span).map(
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
  const getMergedJson = (versions: readonly OpenVersion[]) =>
    merge(sideEdits, versions);

  // A goal the person's own takes keep whole is no longer asked about; a paused one still is.
  const takeEdits = getSideEdits(Object.keys(active.takes)).map((edit) => ({
    ...edit,
    candidate: {
      ...edit.candidate,
      ...('state' in edit.current ? { state: edit.current.state } : {}),
    },
  }));
  const takenJson =
    takeEdits.length === 0
      ? null
      : merge(takeEdits, store.getState().runway.versions);
  const takenPays = useMemo(
    () =>
      takenJson === null
        ? null
        : previewChange(
            getPreviewInputs(store.getState(), today),
            JSON.parse(takenJson) as PreviewChange,
          ),
    [takenJson, store, today],
  );
  const goalsBehind =
    kind !== 'payLine' || span?.kind !== 'version' || isHidden
      ? []
      : describeGives({
          pays: takenPays ?? basePays,
          items: changedItems,
          subject: null,
          scope: { kind: 'onward' },
          isHidden: false,
        }).goalsBehind;

  /** The places that get a set amount on every pay, with what the change takes from each today. */
  const listElsewhere = (): {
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
    const short = first.effect.lines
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
    const need =
      kind === 'payLine'
        ? first.effect.moneyBeforeCents - first.effect.moneyAfterCents
        : sum(itemId, 'afterCents') - sum(itemId, 'beforeCents') + short;
    const listed = [
      ...envelopes,
      ...goals.filter(({ version }) => isSavingFor(version.payload)),
    ].flatMap(({ item, version }) => {
      const { funding, name, priority } = version.payload;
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
              givenCents: first.givenBefore[item.id] ?? 0,
              floor: 0,
              suggestedCents: Math.max(
                0,
                sum(item.id, 'beforeCents') - sum(item.id, 'afterCents'),
              ),
              isEssential: priority === 'must',
            },
          ];
    });
    const { offered, leftOut } = splitShortPlaces(listed);
    return { need: Math.max(0, need), places: offered, leftOut };
  };

  const blocker = goalsBehind.some(({ itemId: id }) => !active.goals[id])
    ? CHANGE_GIVES_WORDS.pickGoal
    : null;

  return {
    goalsBehind,
    goalPicks: active.goals,
    takes: active.takes,
    elsewhere: listElsewhere(),
    sideEdits,
    planSide,
    getMergedJson,
    blocker,
    pickGoal: (id: string, pick: GoalPick) =>
      setPicks({
        ...active,
        key: baseJson,
        goals: { ...active.goals, [id]: pick },
      }),
    setTakes: (takes: Record<string, Cents>) =>
      setPicks({ ...active, key: baseJson, takes }),
  };
}

export type ChangeChoices = ReturnType<typeof useChangeChoices>;
