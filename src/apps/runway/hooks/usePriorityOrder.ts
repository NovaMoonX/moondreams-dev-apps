import { useAppSelector } from '@/store';
import {
  getPartRows,
  isDueBeforeNext,
  orderPriorities,
  type PriorityItem,
} from '@apps/runway/engine/priorities';
import {
  selectBillPayments,
  selectBills,
  selectComingDays,
  selectEnvelopes,
  selectGoals,
  selectHorizonItems,
  selectIsMovesLoaded,
  selectIsPlanItemsLoaded,
  selectIsRecordsReady,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useShortItems } from '@apps/runway/hooks/useShortItems';
import { useDeferredLookahead } from '@apps/runway/useDeferredLookahead';
import type { EnvelopeSealed, GoalSealed } from '@apps/runway/types';

export interface PriorityRow {
  rowId: string;
  itemId: string;
  kind: PriorityItem['kind'];
  /** The item's name, with the level after it where its parts are drawn apart. */
  name: string;
  emoji: string | null;
  groupId: string | null;
}

/** Every bill, envelope, goal and event in the order the plan funds them, parts included, so By priority and What comes first never disagree. */
export function usePriorityOrder(today: number) {
  const isLoaded = useAppSelector(
    (state) =>
      selectIsPlanItemsLoaded(state) &&
      selectIsMovesLoaded(state) &&
      selectIsRecordsReady(state),
  );
  const bills = useAppSelector((state) => selectBills(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const payments = useAppSelector((state) => selectBillPayments(state, today));
  const comingDays = useAppSelector((state) => selectComingDays(state, today));
  const lookahead = useDeferredLookahead(today, isLoaded);

  const shortPayments = new Set(
    useShortItems(today).map((short) => `${short.itemId}|${short.on}`),
  );
  // A bill's or a cost's share counts only when the payment won't be whole by its due day.
  const shortDay =
    (lookahead?.shortDays ?? [])
      .map((day) => ({
        ...day,
        draft: {
          lines: day.draft.lines.filter(
            (line) =>
              line.pairing === null &&
              line.shortBy > 0 &&
              ((line.bill === null && !line.cost) ||
                shortPayments.has(
                  `${line.itemId}|${line.bill?.dueOn ?? line.cost?.dueOn}`,
                )),
          ),
        },
      }))
      .find((day) => day.draft.lines.length > 0) ?? null;
  const fullShortDraft =
    lookahead?.shortDays.find((day) => day.dayKey === shortDay?.dayKey)
      ?.draft ?? null;
  const shortNextOn =
    shortDay === null
      ? null
      : (comingDays.find((day) => day.on > shortDay.on)?.on ?? Infinity);
  const nextPayCutoff =
    comingDays.length === 0 ? null : (comingDays[1]?.on ?? Infinity);
  const isDueFirst = (billId: string) => {
    const fromDay =
      fullShortDraft === null || shortNextOn === null
        ? null
        : isDueBeforeNext(fullShortDraft, billId, shortNextOn);
    if (fromDay !== null) return fromDay;
    const next = (payments[billId] ?? []).find(
      (payment) => payment.paid === null && payment.dueOn >= today,
    );
    return (
      nextPayCutoff !== null && next !== undefined && next.dueOn < nextPayCutoff
    );
  };

  const toParts = <P extends EnvelopeSealed | GoalSealed>(
    itemId: string,
    kind: 'envelope' | 'goal',
    payload: P,
  ): PriorityRow[] => {
    const parts = getPartRows(itemId, payload);
    const row = {
      itemId,
      kind,
      emoji: payload.emoji,
      groupId: payload.groupId,
    };
    if (parts.length === 0)
      return [{ ...row, rowId: itemId, name: payload.name }];
    return [
      { ...row, rowId: itemId, name: `${payload.name} · ${payload.priority}` },
      ...parts.map((part) => ({
        ...row,
        rowId: part.rowId,
        name: `${payload.name} · ${part.tier}`,
      })),
    ];
  };

  const rows: PriorityRow[] = [
    ...bills.map(({ item, version }) => ({
      rowId: item.id,
      itemId: item.id,
      kind: 'bill' as const,
      name: version.payload.name,
      emoji: version.payload.emoji,
      groupId: version.payload.groupId,
    })),
    ...envelopes.flatMap(({ item, version }) =>
      toParts(item.id, 'envelope', version.payload),
    ),
    ...horizons.map(({ item, version }) => ({
      rowId: item.id,
      itemId: item.id,
      kind: 'horizon' as const,
      name: version.payload.name,
      emoji: version.payload.emoji,
      groupId: null,
    })),
    ...goals.flatMap(({ item, version }) =>
      toParts(item.id, 'goal', version.payload),
    ),
  ];

  const priorityItems: PriorityItem[] = [
    ...bills.map(({ item, version }) => ({
      itemId: item.id,
      kind: 'bill' as const,
      tier: version.payload.priority,
      orderIndex: version.payload.orderIndex,
      createdAt: item.createdAt,
      isRest: false,
      isDueFirst: isDueFirst(item.id),
    })),
    ...horizons.map(({ item, version }) => ({
      itemId: item.id,
      kind: 'horizon' as const,
      tier: version.payload.priority,
      orderIndex: version.payload.orderIndex,
      createdAt: item.createdAt,
      isRest: false,
      isDueFirst: false,
    })),
    ...[...envelopes, ...goals].flatMap(({ item, version }) => [
      {
        itemId: item.id,
        kind: item.kind as 'envelope' | 'goal',
        tier: version.payload.priority,
        orderIndex: version.payload.orderIndex,
        createdAt: item.createdAt,
        isRest: version.payload.funding.amount.kind === 'rest',
        isDueFirst: false,
      },
      ...getPartRows(item.id, version.payload).map((part) => ({
        itemId: part.rowId,
        kind: item.kind as 'envelope' | 'goal',
        tier: part.tier,
        orderIndex: part.orderIndex,
        createdAt: item.createdAt,
        isRest: false,
        isDueFirst: false,
        lineKey: part.lineKey,
      })),
    ]),
  ];

  return {
    isLoaded,
    bills,
    envelopes,
    goals,
    horizons,
    payments,
    comingDays,
    lookahead,
    shortDay,
    rows: new Map(rows.map((row) => [row.rowId, row])),
    priorityItems,
    order: orderPriorities(priorityItems, shortDay?.draft ?? null),
  };
}
