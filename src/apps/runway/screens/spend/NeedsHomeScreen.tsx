import { useRef, useState } from 'react';
import { ListChecks, ListPlus, Mail } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import HelpTip from '@/components/HelpTip';
import SectionDivider from '@/components/SectionDivider';
import SectionHeader from '@/components/SectionHeader';
import SelectionBar from '@/components/SelectionBar';
import { EMAIL_WORDS } from '@apps/runway/components/emailWords';
import SortingPausedRow from '@apps/runway/components/SortingPausedRow';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAuth } from '@/hooks/useAuth';
import { useSelection } from '@/hooks/useSelection';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { store, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { keepInPlace } from '@/utils/keepInPlace';
import { formatCents } from '@/utils/moneyUtils';
import CoverShortfallSheet, {
  type CoverChoice,
} from '@apps/runway/components/CoverShortfallSheet';
import EnvelopePickSheet from '@apps/runway/components/EnvelopePickSheet';
import BankBadge from '@apps/runway/components/BankBadge';
import ItemBadge from '@apps/runway/components/ItemBadge';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import MoneyInSheet from '@apps/runway/components/MoneyInSheet';
import ItemRow from '@apps/runway/components/ItemRow';
import {
  COVER_WORDS,
  NEEDS_HOME_WORDS,
  PAIR_WORDS,
} from '@apps/runway/constants';
import { splitAtShortfall } from '@apps/runway/engine/spill';
import { useShortfallMove } from '@apps/runway/hooks/useShortfallMove';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import PurchaseScreen from '@apps/runway/screens/spend/PurchaseScreen';
import {
  assignPurchases,
  PartlyAssignedError,
  returnPurchaseToWaiting,
  type PurchaseAssignment,
} from '@apps/runway/store/actions/purchaseActions';
import {
  selectAllCards,
  selectAwaitingSortCount,
  selectItemLooks,
  selectIsNeedsHomeLoaded,
  selectIsSortingPaused,
  selectNeedsHomeSections,
  selectIsNeedsHomeSettled,
  type NeedsHomeMove,
  selectSyncedBrandsByKey,
} from '@apps/runway/store/selectors/runwaySelectors';
import {
  getPickEffect,
  getSpilledLines,
} from '@apps/runway/store/selectors/spillSelectors';
import type { OpenPurchase, PurchaseLine } from '@apps/runway/types';
import {
  describePurchaseAssigned,
  describePurchaseKeptFree,
  describePurchaseReturned,
} from '@apps/runway/utils/purchaseText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { borrowPurchaseBrand } from '@apps/runway/engine/purchaseBrands';
import { getCardNamer, getPairSideName } from '@apps/runway/engine/pairing';
import { isBankMove } from '@apps/runway/engine/matching';

interface NeedsHomeScreenProps {
  onClose: () => void;
}

/** Where a waiting purchase came from: the card or account the bank sent it for. */
const useSourceName = () => {
  const cards = useAppSelector((state) => state.runway.cards);
  const accounts = useAppSelector((state) => state.runway.accounts);
  return (purchase: OpenPurchase) =>
    cards.find((card) => card.id === purchase.paidByCardId)?.name ??
    accounts.find((account) => account.id === purchase.accountId)?.name ??
    (purchase.source === 'email'
      ? EMAIL_WORDS.fromEmail
      : NEEDS_HOME_WORDS.fromBank);
};

function NeedsHomeRow({
  purchase,
  sourceName,
  place = null,
  name = null,
  kind = null,
  tick,
  onOpen,
  onHold,
}: {
  purchase: OpenPurchase;
  sourceName: string;
  place?: string | null;
  /** The row's name when it is not the purchase's own (a move reads "Checking to Savings"). */
  name?: string | null;
  /** What the row is, in front of its date, in place of where it came from. */
  kind?: string | null;
  /** Select mode: the row ticks instead of opening. */
  tick?: { checked: boolean; onChange: (checked: boolean) => void };
  onOpen: () => void;
  /** Press and hold: starts select mode with this row ticked. */
  onHold?: () => void;
}) {
  const { isHidden } = useValuesHidden();
  const brand = borrowPurchaseBrand(
    purchase,
    useAppSelector(selectSyncedBrandsByKey),
  );
  const fromAccount = useAppSelector((state) =>
    state.runway.accounts.find((entry) => entry.id === purchase.accountId),
  );
  const isIn = purchase.amountCents < 0;
  const title =
    name ??
    (purchase.label?.trim() ||
      purchase.merchant?.trim() ||
      (isIn ? NEEDS_HOME_WORDS.moneyIn : NEEDS_HOME_WORDS.untitled));
  const detail = (
    kind !== null
      ? [kind, formatDateOrdinalUTC(purchase.date)]
      : [
          formatDateOrdinalUTC(purchase.date),
          ...(purchase.status === 'pending' ? [NEEDS_HOME_WORDS.pending] : []),
          sourceName,
          ...(purchase.source === 'email' &&
          sourceName !== EMAIL_WORDS.fromEmail
            ? [EMAIL_WORDS.fromEmail]
            : []),
          ...(place === null ? [] : [place]),
        ]
  ).join(' · ');
  const amount = isIn
    ? `+${formatCents(-purchase.amountCents)}`
    : formatCents(purchase.amountCents);
  return (
    <ItemRow
      name={title}
      nameMark={
        purchase.source === 'email' && (
          <>
            <Mail
              className='text-muted-foreground ml-1.5 inline h-3.5 w-3.5 align-[-2px]'
              aria-hidden='true'
            />
          </>
        )
      }
      leading={
        name === null &&
        kind === null &&
        (brand !== null || !isBankMove(purchase)) ? (
          <PurchaseMark
            logo={brand?.logo ?? null}
            domain={brand?.domain ?? null}
            name={title}
            emoji={null}
          />
        ) : fromAccount ? (
          <BankBadge
            name={fromAccount.institution}
            linkId={fromAccount.linkId}
          />
        ) : (
          <ItemBadge name={title} emoji={null} />
        )
      }
      detail={detail}
      figure={amount}
      ariaLabel={`${isHidden ? title : `${title}, ${amount}`}, ${detail}${tick ? '' : '. Open'}`}
      tick={
        tick ? { ...tick, label: NEEDS_HOME_WORDS.selectRow(title) } : undefined
      }
      onOpen={tick ? undefined : onOpen}
      onLongPress={onHold}
    />
  );
}

type ListSection = 'moves' | 'moneyIn' | 'maybeTwice' | 'charges';
type ShownRows = Map<string, { section: ListSection; index: number }>;
type Sections = ReturnType<typeof selectNeedsHomeSections>;

const captureShown = (sections: Sections): ShownRows =>
  new Map(
    [
      ...sections.moves.map(({ purchase }) => ['moves', purchase] as const),
      ...sections.moneyIn.map((purchase) => ['moneyIn', purchase] as const),
      ...sections.maybeTwice.map(
        (purchase) => ['maybeTwice', purchase] as const,
      ),
      ...sections.charges.map((purchase) => ['charges', purchase] as const),
    ].map(([section, purchase], index) => [purchase.id, { section, index }]),
  );

/** The list as the person last saw it: rows keep their place, a row that left stays gone, and anything that arrived or now belongs in another section waits to be shown. */
const holdStill = (live: Sections, shown: ShownRows | null) => {
  if (shown === null) return { ...live, newCount: 0 };
  const now = captureShown(live);
  const byId = new Map(
    [
      ...live.moves.map(({ purchase }) => purchase),
      ...live.moneyIn,
      ...live.maybeTwice,
      ...live.charges,
    ].map((purchase) => [purchase.id, purchase]),
  );
  const isKept = (id: string, section: ListSection) =>
    now.get(id)?.section === section;
  const rowsOf = (section: ListSection) =>
    [...shown]
      .filter(([id, place]) => place.section === section && isKept(id, section))
      .sort(([, a], [, b]) => a.index - b.index)
      .flatMap(([id]) => byId.get(id) ?? []);
  const liveMoves = new Map(live.moves.map((move) => [move.purchase.id, move]));
  return {
    moves: rowsOf('moves').flatMap(
      (purchase) => liveMoves.get(purchase.id) ?? [],
    ),
    moneyIn: rowsOf('moneyIn'),
    maybeTwice: rowsOf('maybeTwice'),
    charges: rowsOf('charges'),
    newCount: [...now].filter(
      ([id, place]) => shown.get(id)?.section !== place.section,
    ).length,
  };
};

/** Purchases that came in from a linked bank and wait for an envelope, quickest first: moves and card payments, money in, history that may be in twice, then the charges, which can be sorted several at a time. The list holds still while it is open. */
function NeedsHomeList({ onClose }: NeedsHomeScreenProps) {
  const today = todayAsUtcDate();
  const live = useAppSelector((state) => selectNeedsHomeSections(state, today));
  const isLoaded = useAppSelector(selectIsNeedsHomeLoaded);
  const awaitingSortCount = useAppSelector((state) =>
    selectAwaitingSortCount(state, today),
  );
  const [shown, setShown] = useState<ShownRows | null>(() =>
    isLoaded ? captureShown(live) : null,
  );
  const { moves, moneyIn, maybeTwice, charges, newCount } = holdStill(
    live,
    shown,
  );
  const isPaused = useAppSelector(selectIsSortingPaused);
  const sourceNameOf = useSourceName();
  const looks = useAppSelector(selectItemLooks);
  const accounts = useAppSelector((state) => state.runway.accounts);
  const cards = useAppSelector(selectAllCards);
  const { user } = useAuth();
  const { addToast } = useToast();
  const selection = useSelection();
  const chargesRef = useRef<HTMLUListElement>(null);
  const [openId, setOpenIdNow] = useState<string | null>(null);
  const [openedSnapshot, setOpenedSnapshot] = useState<OpenPurchase | null>(
    null,
  );
  const [sent, setSent] = useState<OpenPurchase | null>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [asking, setAsking] = useState<{
    envelopeId: string;
    leftCents: number;
    shortCents: number;
  } | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const moveShortfall = useShortfallMove();
  const [isWriting, setIsWriting] = useState(false);
  const allLive = [
    ...live.moves.map((move) => move.purchase),
    ...live.charges,
    ...live.moneyIn,
    ...live.maybeTwice,
  ];
  // An open sheet keeps the purchase it opened on, so a sort elsewhere never closes or swaps it.
  const opened =
    allLive.find((entry) => entry.id === openId) ??
    (openedSnapshot?.id === openId ? openedSnapshot : null);
  const setOpenId = (id: string | null) => {
    setOpenIdNow(id);
    setOpenedSnapshot(allLive.find((entry) => entry.id === id) ?? null);
  };
  const isMoneyIn = opened !== null && opened.amountCents < 0;
  const cardNameOf = getCardNamer(cards);
  const selected = charges.filter((purchase) => selection.ids.has(purchase.id));
  const isAllTicked = charges.length > 0 && selected.length === charges.length;
  const isNothingTicked = selected.length === 0;

  const nameOf = (envelopeId: string) =>
    looks.get(envelopeId)?.name ?? 'An envelope';
  const placeOf = (purchase: OpenPurchase) =>
    NEEDS_HOME_WORDS.inEnvelope(
      purchase.lines
        .map((line) =>
          line.envelopeId === null
            ? null
            : (looks.get(line.envelopeId)?.name ?? null),
        )
        .find((name) => name !== null) ?? 'an envelope',
    );
  const getMoveName = ({ purchase, others, isAmbiguous }: NeedsHomeMove) => {
    if (isAmbiguous) return null;
    const to = getPairSideName(others[0].purchase, accounts, cardNameOf);
    return others[0].kind === 'cardPayment'
      ? PAIR_WORDS.cardPaymentRow(to)
      : PAIR_WORDS.rowName(getPairSideName(purchase, accounts, cardNameOf), to);
  };

  const putBack = async (uid: string, written: readonly OpenPurchase[]) => {
    const encryption = await getRunwayEncryption(uid);
    const results = await written.reduce<Promise<boolean[]>>(
      async (previous, purchase) => {
        const done = await previous;
        const isBack = await returnPurchaseToWaiting(
          uid,
          encryption,
          purchase,
          describePurchaseReturned(purchase, nameOf),
          { ruleId: null, assignedBy: 'person' },
        ).then(
          () => true,
          () => false,
        );
        return [...done, isBack];
      },
      Promise.resolve([]),
    );
    const count = results.filter(Boolean).length;
    addToast({
      title:
        count === written.length
          ? NEEDS_HOME_WORDS.bulkUndone(count)
          : NEEDS_HOME_WORDS.bulkUndoPartly(count, written.length),
      type: count === written.length ? 'success' : 'warning',
    });
    return count === written.length;
  };

  const runBulk = async (
    entries: PurchaseAssignment[],
    getTitle: (written: number, total: number) => string,
    afterUndo: (() => Promise<unknown>) | null = null,
  ) => {
    if (!user || isWriting || entries.length === 0) return;
    const uid = user.uid;
    setIsWriting(true);
    const outcome = await getRunwayEncryption(uid)
      .then((encryption) => assignPurchases(uid, encryption, entries))
      .then(
        (written) => ({ written, error: null as unknown }),
        (error: unknown) =>
          error instanceof PartlyAssignedError
            ? { written: error.written, error: error.cause }
            : { written: [] as OpenPurchase[], error },
      );
    setIsWriting(false);
    if (outcome.written.length === 0) {
      if (afterUndo) void afterUndo();
      addToast({
        title: NEEDS_HOME_WORDS.failed,
        description: getErrorMessage(outcome.error, ''),
        type: 'error',
      });
      return;
    }
    const { written } = outcome;
    addToast({
      title: getTitle(written.length, entries.length),
      description:
        outcome.error === null ? undefined : NEEDS_HOME_WORDS.bulkPartlyFailed,
      type: outcome.error === null ? 'success' : 'warning',
      duration: UNDO_WINDOW_MS,
      action: {
        label: NEEDS_HOME_WORDS.undo,
        onClick: () =>
          void putBack(uid, written)
            .then((isAllBack) => {
              if (!afterUndo) return null;
              if (isAllBack) return afterUndo();
              addToast({ title: COVER_WORDS.moveStays, type: 'info' });
              return null;
            })
            .catch((undoError: unknown) =>
              addToast({
                title: NEEDS_HOME_WORDS.undoFailed,
                description: getErrorMessage(undoError, ''),
                type: 'error',
              }),
            ),
      },
    });
    selection.exit();
  };

  const keepFree = () =>
    runBulk(
      selected.map((purchase) => ({
        purchase,
        lines: [
          {
            envelopeId: null,
            cents: purchase.amountCents,
            via: 'free' as const,
          },
        ],
        summary: describePurchaseKeptFree(purchase, () => ''),
      })),
      NEEDS_HOME_WORDS.bulkKept,
    );

  const planBulk = (envelopeId: string, choice: CoverChoice | null) => {
    const state = store.getState();
    return selected.reduce<{
      entries: PurchaseAssignment[];
      leftCents: number | null;
      shortCents: number;
    }>(
      (done, purchase) => {
        const taken = done.entries
          .flatMap((entry) => entry.lines)
          .map((line) => ({ ...line, cents: -line.cents }));
        const effect = getPickEffect(
          state,
          envelopeId,
          purchase.amountCents,
          taken,
          purchase.date,
        );
        const lines: PurchaseLine[] =
          effect.shortCents > 0 && choice === 'useRest'
            ? splitAtShortfall(
                envelopeId,
                purchase.amountCents,
                effect.shortCents,
              )
            : effect.shortCents > 0 && choice === 'moveIn'
              ? [{ envelopeId, cents: purchase.amountCents, via: 'chosen' }]
              : getSpilledLines(
                  state,
                  [{ envelopeId, cents: purchase.amountCents, via: 'chosen' }],
                  taken,
                  purchase.date,
                );
        return {
          entries: [
            ...done.entries,
            {
              purchase,
              lines,
              summary: describePurchaseAssigned(purchase, lines, nameOf),
            },
          ],
          leftCents: done.leftCents ?? effect.leftCents,
          shortCents: done.shortCents + effect.shortCents,
        };
      },
      { entries: [], leftCents: null, shortCents: 0 },
    );
  };

  const bulkEffectOf = (envelopeId: string) => {
    const { entries, leftCents } = planBulk(envelopeId, null);
    const left = leftCents ?? 0;
    const taken = entries
      .flatMap((entry) => entry.lines)
      .reduce(
        (sum, line) =>
          line.envelopeId === envelopeId ? sum + line.cents : sum,
        0,
      );
    const spillTo = entries.flatMap((entry) =>
      entry.lines.flatMap((line) =>
        line.via === 'spill' ? [line.envelopeId] : [],
      ),
    );
    return { leftCents: left, afterCents: left - taken, spillTo };
  };

  const placedTitle =
    (envelopeId: string) => (written: number, total: number) =>
      NEEDS_HOME_WORDS.bulkPlaced(written, total, nameOf(envelopeId));

  const putInEnvelope = (envelopeId: string) => {
    setIsPicking(false);
    const plan = planBulk(envelopeId, null);
    if (plan.shortCents > 0) {
      setAskError(null);
      setAsking({
        envelopeId,
        leftCents: plan.leftCents ?? 0,
        shortCents: plan.shortCents,
      });
      return;
    }
    void runBulk(plan.entries, placedTitle(envelopeId));
  };

  const cover = async (choice: CoverChoice) => {
    if (!asking || isWriting) return;
    const { envelopeId } = asking;
    const plan = planBulk(envelopeId, choice);
    const { shortCents } = planBulk(envelopeId, null);
    if (choice !== 'moveIn' || shortCents === 0) {
      setAsking(null);
      void runBulk(plan.entries, placedTitle(envelopeId));
      return;
    }
    setIsWriting(true);
    setAskError(null);
    const takeBack = await moveShortfall(
      envelopeId,
      shortCents,
      nameOf(envelopeId),
    ).catch((moveError: unknown) => {
      setAskError(getErrorMessage(moveError, COVER_WORDS.moveFailed));
      return null;
    });
    setIsWriting(false);
    if (takeBack === null) return;
    setAsking(null);
    void runBulk(plan.entries, placedTitle(envelopeId), takeBack);
  };

  const renderRows = (rows: readonly OpenPurchase[], isPlaced = false) => (
    <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
      {rows.map((purchase) => (
        <NeedsHomeRow
          key={purchase.id}
          purchase={purchase}
          sourceName={sourceNameOf(purchase)}
          place={isPlaced ? placeOf(purchase) : null}
          onOpen={() => setOpenId(purchase.id)}
        />
      ))}
    </ul>
  );

  const getMoveKindLabel = (id: string) => {
    const move = moves.find((entry) => entry.purchase.id === id);
    if (!move) return undefined;
    return move.others[0].kind === 'cardPayment'
      ? NEEDS_HOME_WORDS.cardPaymentKind
      : NEEDS_HOME_WORDS.moveKind;
  };

  const holdRow = (id: string) => {
    const index = charges.findIndex((entry) => entry.id === id);
    keepInPlace(
      () => chargesRef.current?.children[index] ?? null,
      () => selection.begin([id]),
    );
  };

  const keepRowsInPlace = (change: () => void) => {
    const rows = [...(chargesRef.current?.children ?? [])];
    const firstShown = rows.findIndex(
      (row) => row.getBoundingClientRect().bottom > 0,
    );
    keepInPlace(
      () => chargesRef.current?.children[Math.max(firstShown, 0)] ?? null,
      change,
    );
  };

  const cancelSelecting = () => keepRowsInPlace(selection.exit);

  const selectingHeader = (
    <SectionHeader
      title={NEEDS_HOME_WORDS.chargesHeading}
      action={
        <span className='flex items-center gap-2'>
          <Button
            type='button'
            variant='secondary'
            size='sm'
            rounded='full'
            className='h-7 px-3 whitespace-nowrap'
            onClick={() => selection.toggle(charges.map((entry) => entry.id))}
          >
            {isAllTicked
              ? NEEDS_HOME_WORDS.clearAll
              : NEEDS_HOME_WORDS.selectAll}
          </Button>
          <Button
            type='button'
            variant='secondary'
            size='sm'
            rounded='full'
            className='h-7 px-3 whitespace-nowrap'
            onClick={cancelSelecting}
          >
            {NEEDS_HOME_WORDS.cancelSelect}
          </Button>
        </span>
      }
    />
  );

  const selectChip = (
    <Button
      type='button'
      variant='base'
      size='sm'
      className="bg-muted text-foreground! border-border hover:bg-accent relative h-7 min-h-0 gap-1 rounded-full border px-3 py-0 text-sm font-medium whitespace-nowrap after:absolute after:-inset-x-1 after:-inset-y-[7px] after:content-['']"
      onClick={() => keepRowsInPlace(selection.start)}
    >
      <ListChecks className='h-3.5 w-3.5' aria-hidden='true' />
      {NEEDS_HOME_WORDS.select}
    </Button>
  );

  return (
    <Subview
      title={NEEDS_HOME_WORDS.title}
      onClose={onClose}
      onBack={selection.isActive ? cancelSelecting : undefined}
      headerAction={<ValuesEyeButton />}
    >
      <div className='space-y-4'>
        {isLoaded && isPaused && (
          <div
            inert={selection.isActive}
            className={selection.isActive ? 'opacity-50' : undefined}
          >
            <SortingPausedRow />
          </div>
        )}
        {!isLoaded ? (
          <p className='text-muted-foreground text-sm'>
            {NEEDS_HOME_WORDS.loading}
          </p>
        ) : moves.length +
            moneyIn.length +
            maybeTwice.length +
            charges.length ===
          0 ? (
          newCount === 0 &&
          awaitingSortCount === 0 && (
            <p className='text-muted-foreground text-sm'>
              {NEEDS_HOME_WORDS.empty}
            </p>
          )
        ) : (
          <>
            <div
              inert={selection.isActive}
              className={join('space-y-4', selection.isActive && 'opacity-50')}
            >
              <div>
                <HelpTip
                  title={NEEDS_HOME_WORDS.title}
                  badgeLabel={NEEDS_HOME_WORDS.countedChip}
                >
                  <p>{NEEDS_HOME_WORDS.intro}</p>
                </HelpTip>
              </div>
              {moves.length > 0 && (
                <div className='space-y-2'>
                  <SectionDivider
                    label={NEEDS_HOME_WORDS.movesHeading}
                    trailing={
                      <HelpTip title={NEEDS_HOME_WORDS.movesHeading}>
                        <p>{NEEDS_HOME_WORDS.movesHelp}</p>
                      </HelpTip>
                    }
                  />
                  <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
                    {moves.map((move) => (
                      <NeedsHomeRow
                        key={move.purchase.id}
                        purchase={move.purchase}
                        sourceName={sourceNameOf(move.purchase)}
                        name={getMoveName(move)}
                        kind={
                          move.others[0].kind === 'cardPayment'
                            ? NEEDS_HOME_WORDS.cardPaymentKind
                            : NEEDS_HOME_WORDS.moveKind
                        }
                        onOpen={() => setOpenId(move.purchase.id)}
                      />
                    ))}
                  </ul>
                </div>
              )}
              {moneyIn.length > 0 && (
                <div className='space-y-2'>
                  <SectionDivider
                    label={NEEDS_HOME_WORDS.moneyIn}
                    trailing={
                      <HelpTip title={NEEDS_HOME_WORDS.moneyIn}>
                        <p>{NEEDS_HOME_WORDS.moneyInHelp}</p>
                      </HelpTip>
                    }
                  />
                  {renderRows(moneyIn)}
                </div>
              )}
              {maybeTwice.length > 0 && (
                <div className='space-y-2'>
                  <SectionDivider
                    label={NEEDS_HOME_WORDS.maybeTwice}
                    trailing={
                      <HelpTip title={NEEDS_HOME_WORDS.maybeTwice}>
                        <p>{NEEDS_HOME_WORDS.maybeTwiceHelp}</p>
                      </HelpTip>
                    }
                  />
                  {renderRows(maybeTwice, true)}
                </div>
              )}
            </div>
            {charges.length > 0 && (
              <div className='space-y-2'>
                {selection.isActive ? (
                  <div className='sticky-day-bar bg-background top-[calc(var(--site-banner-inset,0px)+3.5rem)]! py-2'>
                    {selectingHeader}
                  </div>
                ) : (
                  <SectionDivider
                    label={NEEDS_HOME_WORDS.chargesHeading}
                    trailing={selectChip}
                  />
                )}
                <ul
                  ref={chargesRef}
                  className='border-border divide-border bg-card divide-y rounded-2xl border'
                >
                  {charges.map((purchase) => (
                    <NeedsHomeRow
                      key={purchase.id}
                      purchase={purchase}
                      sourceName={sourceNameOf(purchase)}
                      tick={
                        selection.isActive
                          ? {
                              checked: selection.ids.has(purchase.id),
                              onChange: () => selection.toggle([purchase.id]),
                            }
                          : undefined
                      }
                      onOpen={() => setOpenId(purchase.id)}
                      onHold={() => holdRow(purchase.id)}
                    />
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        {isLoaded && awaitingSortCount > 0 && (
          <p className='text-muted-foreground text-sm text-balance'>
            {NEEDS_HOME_WORDS.awaitingSort(awaitingSortCount)}
          </p>
        )}
        {isLoaded && !isPaused && !selection.isActive && <SortingPausedRow />}
      </div>
      {isLoaded && newCount > 0 && !selection.isActive && (
        <div className='h-12' aria-hidden='true' />
      )}
      {isLoaded && newCount > 0 && !selection.isActive && (
        <div className='pointer-events-none sticky bottom-4 z-30 flex h-0 items-end justify-center'>
          <Button
            type='button'
            variant='base'
            size='sm'
            className="bg-accent text-accent-foreground! border-border pointer-events-auto relative h-9 min-h-0 gap-1.5 rounded-full border px-4 py-0 text-sm font-medium whitespace-nowrap shadow-md after:absolute after:inset-x-0 after:-inset-y-[2px] after:content-['']"
            onClick={() => setShown(captureShown(live))}
          >
            <ListPlus className='h-4 w-4' aria-hidden='true' />
            {NEEDS_HOME_WORDS.newArrivals(newCount)}
          </Button>
        </div>
      )}
      {selection.isActive && charges.length > 0 && (
        <SelectionBar
          note={
            isNothingTicked
              ? NEEDS_HOME_WORDS.nothingTicked
              : NEEDS_HOME_WORDS.selectedCount(selected.length)
          }
          actions={[
            {
              key: 'envelope',
              label: NEEDS_HOME_WORDS.bulkPut,
              shortLabel: NEEDS_HOME_WORDS.bulkPutShort,
              isDisabled: isNothingTicked || isWriting,
              onClick: () => setIsPicking(true),
            },
          ]}
          primary={{
            key: 'free',
            label: NEEDS_HOME_WORDS.bulkKeepFree,
            shortLabel: NEEDS_HOME_WORDS.bulkKeepFreeShort,
            isDisabled: isNothingTicked,
            isLoading: isWriting,
            onClick: () => void keepFree(),
          }}
        />
      )}
      {isPicking && (
        <EnvelopePickSheet
          subtitle={NEEDS_HOME_WORDS.bulkPickSub(selected.length)}
          effectOf={bulkEffectOf}
          onPick={putInEnvelope}
          onClose={() => setIsPicking(false)}
        />
      )}
      {asking && (
        <CoverShortfallSheet
          name={nameOf(asking.envelopeId)}
          leftCents={asking.leftCents}
          shortCents={asking.shortCents}
          isMany={selected.length > 1}
          isBusy={isWriting}
          error={askError}
          onChoose={(choice) => void cover(choice)}
          onClose={() => setAsking(null)}
        />
      )}
      {openId !== null && !isMoneyIn && (
        <PurchaseScreen
          key={openId}
          purchaseId={openId}
          kindLabel={getMoveKindLabel(openId)}
          fallback={opened ?? (sent?.id === openId ? sent : null)}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
          onSuggestRule={setSent}
          hasGroupLink={false}
        />
      )}
      {opened !== null && isMoneyIn && (
        <MoneyInSheet
          key={opened.id}
          purchase={opened}
          onClose={() => setOpenId(null)}
        />
      )}
    </Subview>
  );
}

/** Mounted again once the purchases and the server's last run are known, so the list holds still from what it first showed. */
function NeedsHomeScreen(props: NeedsHomeScreenProps) {
  const isReady = useAppSelector(selectIsNeedsHomeSettled);
  return <NeedsHomeList key={isReady ? 'ready' : 'loading'} {...props} />;
}

export default NeedsHomeScreen;
