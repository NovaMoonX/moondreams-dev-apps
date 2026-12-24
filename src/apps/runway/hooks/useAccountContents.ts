import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ACCOUNT_WORDS } from '@apps/runway/constants';
import { getNextDueOn } from '@apps/runway/engine/cards';
import { selectCardsWithBankDue } from '@apps/runway/store/selectors/cardStatementSelectors';
import { useWaitingCardIds } from '@apps/runway/hooks/useOpenCardMoves';
import { selectCardDueOnByCard } from '@apps/runway/store/selectors/cardMoveSelectors';
import {
  getAccountBreakdown,
  getHolderById,
} from '@apps/runway/engine/accounts';
import type {
  AccountShare,
  WaitingMove,
} from '@apps/runway/engine/accountShares';
import { getCardNamer } from '@apps/runway/engine/pairing';
import { selectBankBacking } from '@apps/runway/store/selectors/balanceSelectors';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  selectAccountHoldings,
  selectAccounts,
  selectAllCards,
  selectBills,
  selectEnvelopes,
  selectGoals,
  selectIsLedgerReady,
  selectItemLooks,
  selectItemNames,
  selectMainAccountId,
  selectOpenHorizonItems,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  selectAccountSharesWaiting,
  selectCardMoveRows,
} from '@apps/runway/store/selectors/waitingMoveSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import { selectHomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import { selectStoppedHolding } from '@apps/runway/store/selectors/stoppedSelectors';
import type { OpenAccount } from '@apps/runway/types';
import {
  getArrivedCents,
  getAskedArrivals,
  getOtherCardMoves,
  getSentOnCents,
  getBarCents,
  isCardMoveAsked,
  isOffBar,
  mergeItems,
  splitPassing,
} from '@apps/runway/utils/accountContents';
import type { ContentsRow } from '@apps/runway/utils/accountContents';
import { useValuesHidden } from '@/hooks/useValuesHidden';

/** Everything an account's sheet lists as being in it, and the items it could hold. */
export function useAccountContents(account: OpenAccount, today: number) {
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
  const stoppedEnvelopes = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'envelope'),
  );
  const stoppedBills = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'bill'),
  );
  const stoppedGoals = useAppSelector((state) =>
    selectStoppedHolding(state, today, 'goal'),
  );
  const isBacked = useAppSelector(selectBankBacking).isBacked;
  const shares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const payday = useAppSelector((state) =>
    selectIsLedgerReady(state) ? selectHomeMoves(state, today) : null,
  );
  const isLink = useAppSelector(selectLevel) === 'link';
  const balances = useAppSelector(selectBalances);
  const assignedByItem = balances.assignedByItem;
  const mainAccountId = useAppSelector(selectMainAccountId);
  const isMain = mainAccountId === account.id;
  const looks = useAppSelector(selectItemLooks);
  const allCards = useAppSelector(selectAllCards);
  const cardMoveRows = useAppSelector(selectCardMoveRows);
  const waitingCardIds = useWaitingCardIds(cardMoveRows, today);
  const dueOnByCard = useAppSelector(selectCardDueOnByCard);
  const bankDueCards = useAppSelector(selectCardsWithBankDue);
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
            detail: [
              ...stoppedEnvelopes,
              ...stoppedBills,
              ...stoppedGoals,
            ].find((row) => row.itemId === line.id)?.fact,
          },
        ];
  const cardOf = (cardId: string, alsoFrom?: string) => {
    const card = allCards.find((entry) => entry.id === cardId);
    return card === undefined
      ? undefined
      : { id: card.id, issuer: card.issuer, linkId: card.linkId, alsoFrom };
  };
  const toShortNames = (names: readonly string[]) =>
    names.length > 1
      ? ACCOUNT_WORDS.firstAndMore(names[0], names.length - 1)
      : (names[0] ?? '');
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
      const cents = moves.reduce((sum, move) => sum + move.cents, 0);
      const { door } = moves[0];
      const cardMoney =
        door.kind === 'card'
          ? shares.accounts
              .find((entry) => entry.accountId === otherId)
              ?.cardMoney.find((entry) => entry.cardId === door.cardId)
          : undefined;
      return {
        id: `${kind}-${key}`,
        name:
          kind === 'waiting'
            ? ACCOUNT_WORDS.waitingTo(otherName)
            : ACCOUNT_WORDS.comingFrom(otherName),
        chip:
          door.kind === 'card'
            ? cardChipOf(door.cardId, otherName)
            : kind === 'waiting'
              ? ACCOUNT_WORDS.chipToMove(otherName)
              : ACCOUNT_WORDS.chipComing(otherName),
        emoji: null,
        cents,
        kind,
        card: door.kind === 'card' ? cardOf(door.cardId) : undefined,
        detail: toShortNames(names) || null,
        route: {
          fromAccountId: kind === 'waiting' ? own.accountId : otherId,
          toAccountId: kind === 'waiting' ? otherId : own.accountId,
          codes: [...new Set(moves.flatMap((move) => move.code ?? []))],
        },
        ...(cardMoney?.cents === cents
          ? { parts: cardMoney.parts }
          : { items: mergeItems(moves.flatMap((move) => move.items)) }),
        doors: moves.map((move) => move.door),
      };
    });
  };
  const withPaydayNotes = (
    rows: ContentsRow[],
    own: AccountShare,
  ): ContentsRow[] => {
    const hops = isLink
      ? (payday?.moves ?? []).filter(
          (hop) => hop.fromAccountId === own.accountId,
        )
      : [];
    if (hops.length === 0) return rows;
    const asks = (cents: number) =>
      ACCOUNT_WORDS.paydayAsks(formatCents(cents));
    const cardIds = new Set(own.cardMoney.map((entry) => entry.cardId));
    const askedForCard = (cardId: string) =>
      hops
        .flatMap((hop) => hop.parts)
        .filter((part) => part.itemId === cardId)
        .reduce((sum, part) => sum + part.cents, 0);
    // What a hop asks beyond its cards' rows is what the waiting and passing rows to that account should add to.
    const offBy = new Map(
      hops.flatMap((hop) => {
        const asked =
          hop.cents -
          hop.parts
            .filter((part) => cardIds.has(part.itemId))
            .reduce((sum, part) => sum + part.cents, 0);
        const listed = own.waitingOut
          .filter(
            (move) =>
              move.door.kind === 'payday' &&
              move.otherAccountId === hop.toAccountId,
          )
          .reduce((sum, move) => sum + move.cents, 0);
        const row = rows.find(
          (entry) =>
            (entry.kind === 'waiting' || entry.kind === 'passing') &&
            entry.route?.toAccountId === hop.toAccountId,
        );
        return asked === listed || row === undefined
          ? []
          : [[row.id, asks(hop.cents)] as const];
      }),
    );
    return rows.map((row) => {
      if (row.kind !== 'card' || row.card === undefined) {
        return { ...row, note: offBy.get(row.id) };
      }
      const asked = askedForCard(row.card.id);
      return asked === 0 || asked === row.cents
        ? row
        : { ...row, note: asks(asked) };
    });
  };
  const getShareRows = (own: AccountShare): ContentsRow[] => {
    const cardArrivals = getAskedArrivals(
      own.waitingIn,
      payday?.moves ?? [],
      waitingCardIds,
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
      const barCents = getArrivedCents(
        row.cents,
        arrivingByItem.get(row.id) ?? 0,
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
      items: entry.items,
      doors: entry.doors,
    }));
    const rows: ContentsRow[] = [
      ...own.held.flatMap((line) => toNamedRow(line, 'held').map(withArriving)),
      ...own.counted.flatMap((line) =>
        toNamedRow(line, 'counted').map(withArriving),
      ),
      ...own.cardMoney.map((entry): ContentsRow => {
        const names = entry.itemIds.map(nameOf).filter((name) => name !== '');
        const move = cardMoveRows.find(
          (row) =>
            row.cardId === entry.cardId && row.fromAccountId === own.accountId,
        );
        const isAsked = isCardMoveAsked(
          payday?.moves ?? [],
          own.accountId,
          entry.cardId,
          waitingCardIds,
        );
        const asked = isAsked ? move : undefined;
        const others = move
          ? getOtherCardMoves(cardMoveRows, entry.cardId, own.accountId)
          : null;
        const alsoFrom = others
          ? ACCOUNT_WORDS.partsAlsoFrom(
              formatCents(others.cents),
              others.fromAccountIds.map(accountNameOf).join(', '),
            )
          : undefined;
        const getCardDetail = () => {
          if (asked) {
            return ACCOUNT_WORDS.waitingMovesTo(
              accountNameOf(asked.toAccountId),
            );
          }
          const dueDay =
            bankDueCards.find((card) => card.id === entry.cardId)?.dueDay ??
            null;
          const dueOn =
            dueOnByCard[entry.cardId] ?? getNextDueOn(dueDay, today);
          return move && dueOn !== null
            ? ACCOUNT_WORDS.cardDue(formatDateOrdinalUTC(dueOn))
            : toShortNames(names) || ACCOUNT_WORDS.cardMoneyOther;
        };
        return {
          id: `card-${entry.cardId}`,
          name: ACCOUNT_WORDS.cardMoney(cardNameOf(entry.cardId)),
          emoji: null,
          cents: entry.cents,
          kind: 'card',
          card: cardOf(entry.cardId, alsoFrom),
          parts: entry.parts,
          code: asked?.code ?? null,
          detail: getCardDetail(),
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
      ...own.startedOut.map((entry) => ({
        id: `started-${entry.cardId}`,
        name: ACCOUNT_WORDS.startedOut(cardNameOf(entry.cardId)),
        emoji: null,
        cents: entry.cents,
        kind: 'started' as const,
        card: cardOf(entry.cardId),
        detail: ACCOUNT_WORDS.startedOutSub,
      })),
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
      ...own.moved.map((move): ContentsRow => {
        const isComing = move.cents > 0;
        return {
          id: `moved-${move.id}`,
          name: (isComing ? ACCOUNT_WORDS.movedFrom : ACCOUNT_WORDS.movedTo)(
            accountNameOf(move.otherAccountId),
          ),
          emoji: null,
          cents: Math.abs(move.cents),
          kind: 'moved',
          detail: ACCOUNT_WORDS.movedShort,
          moved: {
            fromAccountId: isComing ? move.otherAccountId : own.accountId,
            toAccountId: isComing ? own.accountId : move.otherAccountId,
            on: move.movedOn,
            until: move.until,
            isComing,
          },
          barCents: 0,
        };
      }),
    ];
    // The rows hold money as moved; the balance does not yet, by what the moved rows list.
    const movedNetCents = own.moved.reduce((sum, move) => sum + move.cents, 0);
    // Transfers through several accounts can leave a little no row covers; it is said, so the list always adds up.
    const restCents =
      own.freeCents === null || own.balanceCents === null
        ? 0
        : rows
            .filter((row) => row.kind !== 'free' && !isOffBar(row))
            .reduce(
              (left, row) => left - getBarCents(row),
              own.balanceCents + movedNetCents - own.freeCents,
            );
    const movedOut = own.moved.filter((move) => move.cents < 0);
    // Only a transfer whose money goes on to where this account already sent it fills the gap.
    const incoming = (isLink ? (payday?.moves ?? []) : []).flatMap((hop) =>
      hop.toAccountId === own.accountId && hop.fromAccountId !== null
        ? hop.parts
            .filter((part) =>
              movedOut.some(
                (move) => move.otherAccountId === part.finalAccountId,
              ),
            )
            .map((part) => ({
              fromAccountId: hop.fromAccountId!,
              cents: part.cents,
            }))
        : [],
    );
    const sentOnCents = getSentOnCents(
      restCents,
      incoming.reduce((sum, move) => sum + move.cents, 0),
      -movedOut.reduce((sum, move) => sum + move.cents, 0),
    );
    const namesOf = (ids: string[]) => [...new Set(ids.map(accountNameOf))];
    const otherCents = restCents + sentOnCents;
    const sentOnRow: ContentsRow = {
      id: 'sent-on',
      name: ACCOUNT_WORDS.sentOnTo(
        namesOf(movedOut.map((move) => move.otherAccountId)),
      ),
      chip: ACCOUNT_WORDS.chipSentOn,
      detail: ACCOUNT_WORDS.sentOnWaits(
        namesOf(incoming.map((move) => move.fromAccountId)),
      ),
      emoji: null,
      cents: -sentOnCents,
      kind: 'sentOn',
    };
    const restRow: ContentsRow = {
      id: 'rest',
      name: ACCOUNT_WORDS.sumOther,
      chip: ACCOUNT_WORDS.sumOther,
      detail: ACCOUNT_WORDS.whyRest,
      emoji: null,
      cents: otherCents,
      kind: 'unexplained',
    };
    return [
      ...rows,
      ...(sentOnCents === 0 ? [] : [sentOnRow]),
      ...(otherCents === 0 ? [] : [restRow]),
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
      ? withPaydayNotes(getShareRows(share), share)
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
    stoppedEnvelopes,
    stoppedBills,
    stoppedGoals,
  };
}
