import { useAppSelector } from '@/store';
import { ACCOUNT_WORDS, joinNames } from '@apps/runway/constants';
import {
  getAccountBreakdown,
  getHolderById,
} from '@apps/runway/engine/accounts';
import type {
  AccountShare,
  WaitingDoor,
  WaitingMove,
} from '@apps/runway/engine/accountShares';
import { getCardNamer } from '@apps/runway/engine/pairing';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectCardMoveRows } from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  selectAccountHoldings,
  selectAccounts,
  selectAllCards,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectItemLooks,
  selectItemNames,
  selectMainAccountId,
  selectOpenHorizonItems,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';
import type { OpenAccount } from '@apps/runway/types';
import { splitPassing } from '@apps/runway/utils/accountContents';
import type { ContentsRow } from '@apps/runway/utils/accountContents';
import { useValuesHidden } from '@/hooks/useValuesHidden';

/** Everything an account's sheet lists as being in it, and the items it could hold. */
export function useAccountContents(
  account: OpenAccount,
  today: number,
  openWaiting: (door: WaitingDoor) => () => void,
) {
  const { isHidden, isScrambled } = useValuesHidden();
  const isUnscaled = isHidden || isScrambled;
  const openAccounts = useAppSelector(selectAccounts);
  const holdings = useAppSelector((state) =>
    selectAccountHoldings(state, today),
  )[account.id];
  const itemNames = useAppSelector(selectItemNames);
  const goals = useAppSelector((state) => selectGoals(state, today));
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const bills = useAppSelector((state) => selectBills(state, today));
  const events = useAppSelector((state) =>
    selectOpenHorizonItems(state, today),
  );
  const isBacked = useAppSelector(selectBankBacking).isBacked;
  const shares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const balances = useAppSelector(selectBalances);
  const assignedByItem = balances.assignedByItem;
  const mainAccountId = useAppSelector(selectMainAccountId);
  const isMain = mainAccountId === account.id;
  const looks = useAppSelector(selectItemLooks);
  const allCards = useAppSelector(selectAllCards);
  const cardMoveRows = useAppSelector(selectCardMoveRows);
  const cardNameOf = getCardNamer(allCards);
  const nameOf = (id: string) =>
    itemNames.find((item) => item.id === id)?.name ?? '';
  const accountNameOf = (id: string) =>
    openAccounts.find((entry) => entry.id === id)?.name ?? '';

  const toHoldRow = ({
    item,
    version,
  }: {
    item: { id: string };
    version: { payload: { name: string } };
  }) => ({
    id: item.id,
    name: version.payload.name,
    emoji: looks.get(item.id)?.emoji ?? null,
    cents: assignedByItem[item.id] ?? 0,
  });
  const allHoldGroups = [
    { heading: ACCOUNT_WORDS.goalsHeading, rows: goals.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.eventsHeading, rows: events.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.envelopesHeading, rows: envelopes.map(toHoldRow) },
    { heading: ACCOUNT_WORDS.billsHeading, rows: bills.map(toHoldRow) },
  ];
  const share = isBacked
    ? (shares.accounts.find((entry) => entry.accountId === account.id) ?? null)
    : null;
  const holdLines = (holdings?.items ?? []).filter(
    (line) => nameOf(line.id) !== '',
  );
  const breakdown = getAccountBreakdown({
    account,
    held: holdLines,
    isMain,
    openItems: allHoldGroups.flatMap((group) => group.rows),
    holderById: getHolderById(openAccounts),
    freeToSpendCents: balances.freeToSpendCents,
  });
  const toNamedRow = (
    line: { id: string; cents: number },
    kind: 'held' | 'counted',
  ): ContentsRow[] =>
    nameOf(line.id) === ''
      ? []
      : [
          {
            id: line.id,
            name: nameOf(line.id),
            emoji: looks.get(line.id)?.emoji ?? null,
            cents: line.cents,
            kind,
          },
        ];
  const cardOf = (cardId: string) => {
    const card = allCards.find((entry) => entry.id === cardId);
    return card === undefined
      ? undefined
      : { id: card.id, issuer: card.issuer, linkId: card.linkId };
  };
  const toWaitingRows = (
    list: readonly WaitingMove[],
    own: AccountShare,
    kind: 'waiting' | 'arriving',
  ): ContentsRow[] => {
    const keyOf = (move: WaitingMove) =>
      move.door.kind === 'card'
        ? `${move.otherAccountId}-card-${move.door.cardId}`
        : move.otherAccountId;
    const keys = [...new Set(list.map(keyOf))];
    const cardChipOf = (cardId: string, otherName: string) =>
      keys.filter((key) => key.endsWith(`-card-${cardId}`)).length > 1
        ? ACCOUNT_WORDS.chipCardFrom(cardNameOf(cardId), otherName)
        : cardNameOf(cardId);
    return keys.map((key) => {
      const moves = list.filter((move) => keyOf(move) === key);
      const otherId = moves[0].otherAccountId;
      const names = [
        ...new Set(
          moves.flatMap((move) =>
            move.items.map((item) => item.name).filter((name) => name !== ''),
          ),
        ),
      ];
      const otherName = accountNameOf(otherId);
      return {
        id: `${kind}-${key}`,
        name:
          kind === 'waiting'
            ? ACCOUNT_WORDS.waitingTo(otherName)
            : ACCOUNT_WORDS.comingFrom(otherName),
        chip:
          moves[0].door.kind === 'card'
            ? cardChipOf(moves[0].door.cardId, otherName)
            : kind === 'waiting'
              ? ACCOUNT_WORDS.chipToMove(otherName)
              : ACCOUNT_WORDS.chipComing(otherName),
        emoji: null,
        cents: moves.reduce((sum, move) => sum + move.cents, 0),
        kind,
        detail: names.length > 0 ? joinNames(names) : null,
        route: {
          fromAccountId: kind === 'waiting' ? own.accountId : otherId,
          toAccountId: kind === 'waiting' ? otherId : own.accountId,
          codes: [...new Set(moves.flatMap((move) => move.code ?? []))],
        },
        open: openWaiting(moves[0].door),
      };
    });
  };
  const getShareRows = (own: AccountShare): ContentsRow[] => {
    const cardArrivals = own.waitingIn.filter(
      (move) => move.door.kind === 'card',
    );
    const split = splitPassing(
      own.waitingIn.filter((move) => move.door.kind !== 'card'),
      own.waitingOut,
      own.accountId,
    );
    const keptCents = new Map(
      [...own.held, ...own.counted].map((line) => [line.id, line.cents]),
    );
    const arrivingByItem = split.arriving
      .flatMap((move) => move.items)
      .reduce(
        (byId, item) =>
          keptCents.has(item.id)
            ? byId.set(item.id, (byId.get(item.id) ?? 0) + item.cents)
            : byId,
        new Map<string, number>(),
      );
    const absorbedCents = [...arrivingByItem.entries()].reduce(
      (sum, [id, cents]) => sum + Math.min(cents, keptCents.get(id) ?? 0),
      0,
    );
    const passingCents = Math.max(
      0,
      split.arriving.reduce((sum, move) => sum + move.cents, 0) - absorbedCents,
    );
    const withArriving = (row: ContentsRow): ContentsRow => {
      const barCents = Math.max(
        0,
        row.cents - (arrivingByItem.get(row.id) ?? 0),
      );
      const sources = split.arriving.flatMap((move) =>
        move.items
          .filter((item) => item.id === row.id)
          .map((item) => ({
            fromAccountId: move.otherAccountId,
            cents: item.cents,
          })),
      );
      const comingIn = sources.reduce<
        { fromAccountId: string; cents: number }[]
      >((list, source) => {
        const room =
          row.cents - barCents - list.reduce((sum, c) => sum + c.cents, 0);
        const cents = Math.min(source.cents, room);
        if (cents <= 0) return list;
        const same = list.find(
          (entry) => entry.fromAccountId === source.fromAccountId,
        );
        return same === undefined
          ? [...list, { fromAccountId: source.fromAccountId, cents }]
          : list.map((entry) =>
              entry === same ? { ...entry, cents: entry.cents + cents } : entry,
            );
      }, []);
      return { ...row, barCents, comingIn };
    };
    const waitingRows = toWaitingRows(split.leaving, own, 'waiting');
    const waitingBarLeft = Math.max(
      0,
      waitingRows.reduce((sum, row) => sum + row.cents, 0) - passingCents,
    );
    const waitingWithBar = waitingRows.reduce<ContentsRow[]>((rows, row) => {
      const left =
        waitingBarLeft -
        rows.reduce((sum, done) => sum + (done.barCents ?? 0), 0);
      return [...rows, { ...row, barCents: Math.min(row.cents, left) }];
    }, []);
    const passingRows = split.passing.map((entry): ContentsRow => ({
      id: `passing-${entry.fromAccountId}-${entry.toAccountId}`,
      name: ACCOUNT_WORDS.passingThrough,
      chip: ACCOUNT_WORDS.chipPassing(accountNameOf(entry.toAccountId)),
      emoji: null,
      cents: entry.cents,
      kind: 'passing',
      detail: ACCOUNT_WORDS.passingOnTo(accountNameOf(entry.toAccountId)),
      route: {
        fromAccountId: entry.fromAccountId,
        toAccountId: entry.toAccountId,
        codes: entry.codes,
      },
      barCents: 0,
      open: openWaiting(entry.door),
    }));
    const cardCodeOf = (cardId: string) =>
      cardMoveRows.find(
        (row) => row.cardId === cardId && row.fromAccountId === own.accountId,
      )?.code ?? null;
    return [
      ...own.held.flatMap((line) => toNamedRow(line, 'held').map(withArriving)),
      ...own.counted.flatMap((line) =>
        toNamedRow(line, 'counted').map(withArriving),
      ),
      ...own.cardMoney.map((entry): ContentsRow => {
        const names = entry.itemIds.map(nameOf).filter((name) => name !== '');
        const movesTo = shares.cardNeeds
          .find((need) => need.cardId === entry.cardId)
          ?.transfers.find(
            (transfer) => transfer.fromAccountId === own.accountId,
          )?.toAccountId;
        const what =
          names.length > 0 ? joinNames(names) : ACCOUNT_WORDS.cardMoneyOther;
        return {
          id: `card-${entry.cardId}`,
          name: ACCOUNT_WORDS.cardMoney(cardNameOf(entry.cardId)),
          emoji: null,
          cents: entry.cents,
          kind: 'card',
          card: cardOf(entry.cardId),
          code: movesTo === undefined ? null : cardCodeOf(entry.cardId),
          detail:
            movesTo === undefined
              ? what
              : `${ACCOUNT_WORDS.waitingMovesTo(accountNameOf(movesTo))} · ${what}`,
        };
      }),
      ...waitingWithBar,
      ...(own.pendingCents > 0
        ? [
            {
              id: 'pending-charges',
              name: ACCOUNT_WORDS.pendingCharges,
              emoji: null,
              cents: own.pendingCents,
              kind: 'pending' as const,
            },
          ]
        : []),
      ...(own.freeCents !== null && (own.freeCents >= 0 || isUnscaled)
        ? [
            {
              id: 'free-to-spend',
              name: ACCOUNT_WORDS.freeToSpendLine,
              emoji: null,
              cents: Math.max(0, own.freeCents),
              kind: 'free' as const,
            },
          ]
        : []),
      ...passingRows,
      ...[
        ...toWaitingRows(split.arriving, own, 'arriving'),
        ...toWaitingRows(cardArrivals, own, 'arriving'),
      ].map((row) => ({ ...row, barCents: 0 })),
    ];
  };
  const notExplained = breakdown.notExplainedCents;
  const contentsRows: ContentsRow[] = [
    ...holdLines.map((line) => ({ ...line, kind: 'held' as const })),
    ...breakdown.counted.map((line) => ({ ...line, kind: 'counted' as const })),
  ]
    .filter((line) => nameOf(line.id) !== '')
    .map((line) => ({
      id: line.id,
      name: nameOf(line.id),
      emoji: looks.get(line.id)?.emoji ?? null,
      cents: line.cents,
      kind: line.kind,
    }));
  const freeRow: ContentsRow[] =
    breakdown.freeToSpendCents === null
      ? []
      : [
          {
            id: 'free-to-spend',
            name: ACCOUNT_WORDS.freeToSpendLine,
            emoji: null,
            cents: breakdown.freeToSpendCents,
            kind: 'free',
          },
        ];
  const notExplainedRow: ContentsRow[] =
    notExplained !== null && (isUnscaled || notExplained > 0)
      ? [
          {
            id: 'not-explained',
            name: ACCOUNT_WORDS.notExplained,
            emoji: null,
            cents: notExplained,
            kind: 'unexplained',
          },
        ]
      : [];
  const allContentsRows =
    share !== null
      ? getShareRows(share)
      : [...contentsRows, ...freeRow, ...notExplainedRow];
  return {
    rows: allContentsRows,
    share,
    unplaced: shares.unplaced,
    holdGroups: allHoldGroups,
    goals,
    events,
    envelopes,
    bills,
    looks,
  };
}
