import { useRef, useState } from 'react';
import { useStore } from 'react-redux';

import {
  Check,
  ChevronDown,
  LogIn,
  Lock,
  TriangleAlert,
  Wallet,
} from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import AmountHero from '@/components/AmountHero';
import ClearOfFooter from '@/components/ClearOfFooter';
import BackLink from '@/components/BackLink';
import DebugDetails from '@/components/DebugDetails';
import ModalFooterActions from '@/components/ModalFooterActions';
import RevealChip from '@/components/RevealChip';
import SearchInput from '@/components/SearchInput';
import { useAuth } from '@/hooks/useAuth';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  centsToInputValue,
  formatCents,
  parseMoneyToCents,
} from '@/utils/moneyUtils';
import AvailableChip from '@apps/runway/components/AvailableChip';
import BankBadge from '@apps/runway/components/BankBadge';
import { MaskedText } from '@apps/runway/components/MaskedText';
import MoveSavedView from '@apps/runway/components/MoveSavedView';
import {
  AVAILABLE_WORDS,
  BILL_SET_ASIDE_WORDS,
  LATE_BILL_WORDS,
  MAX_PURCHASE_CENTS,
  MOVE_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
  SET_HELD_WORDS,
} from '@apps/runway/constants';
import { getKeptInAccountId } from '@apps/runway/engine/accounts';
import { deriveBalances } from '@apps/runway/engine/balances';
import {
  getAccountMoveRoute,
  getHolderMoveCode,
} from '@apps/runway/engine/holderMoves';
import { useMaskedText } from '@apps/runway/hooks/useMaskedText';
import { useUndoTransfer } from '@apps/runway/hooks/useUndoTransfer';
import { getRunwayEncryption } from '@apps/runway/queries/runwayKeyQueries';
import {
  moveLeftover,
  newTransferMoveId,
} from '@apps/runway/store/actions/transferActions';
import { selectAccountSharesWaiting } from '@apps/runway/store/selectors/waitingMoveSelectors';
import {
  stateWithMoves,
  withMove,
} from '@apps/runway/store/selectors/lateBillSelectors';
import { selectBillFillFacts } from '@apps/runway/store/selectors/billFillSelectors';
import { selectBalanceInputs } from '@apps/runway/store/selectors/balanceSelectors';
import { selectFreeToSpend } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectEnvelopes,
  selectGoals,
  selectItemLooks,
  selectMainAccountId,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { Cents, MoveRoute, OpenMove } from '@apps/runway/types';
import {
  describeLateBill,
  describeLateLabel,
  describeLateRows,
  describeLateToast,
  getLateBillSplit,
  isLateShort,
  type LateBillSplit,
} from '@apps/runway/utils/lateBill';
import { toAccountChoice } from '@apps/runway/utils/accountText';
import { describeEnvelopeFigure } from '@apps/runway/utils/purchaseText';
import { isOfflineFailure } from '@apps/runway/utils/offlineText';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import {
  describeShort,
  previewFreeMove,
  type FreeMovePreview,
} from '@apps/runway/utils/savedPreview';

interface SetHeldViewProps {
  itemId: string;
  kind: 'envelope' | 'goal' | 'bill';
  name: string;
  /** What the envelope or goal holds now; for a bill, what is set aside for its next payment. */
  heldCents: Cents;
  /** A bill's next payment that Free to Spend covers, said above the field. */
  coverNote?: string | null;
  /** What a bill's payment has set aside and what is left, said above the field. */
  progressNote?: string | null;
  /** A bill's next payment, so a figure above it is said. */
  paymentCents?: Cents | null;
  /** A bill's late unpaid payments; `heldCents` then covers them and the next one together. */
  lateDueOns?: number[];
  nextDueOn?: number | null;
  /** The account that holds it, with what in it is not set aside (null when its balance is not known). */
  account: {
    name: string;
    isCounted: boolean;
    spareCents: Cents | null;
  } | null;
  accountId: string | null;
  today: number;
  onSeeToMove?: () => void;
  onBack: () => void;
}

interface Option {
  key: string;
  title: string;
  body: string;
  figure: string | null;
  lock: string | null;
  spareCents: Cents | null;
  name: string;
  /** The account whose logo leads the row, and the line under its title. */
  accountId?: string | null;
  line?: string | null;
  itemId?: string | null;
}

interface OtherPlace {
  accountId: string;
  itemId: string | null;
  spareCents: Cents | null;
  name: string;
}

interface OtherGroup {
  accountId: string;
  options: (Option & { place: OtherPlace })[];
}

/** Why a source can't give `cents`; while amounts are hidden only an unknown balance says so, since a lock would give a balance away. */
const getLock = (
  spareCents: Cents | null,
  cents: Cents,
  isHidden: boolean,
  words: { unknown: string; none: string; short: (spare: string) => string },
) => {
  if (spareCents === null) return words.unknown;
  if (isHidden) return null;
  if (spareCents <= 0) return words.none;
  if (spareCents < cents) return words.short(formatCents(spareCents));
  return null;
};

/** What an envelope or goal holds now, or what is set aside for a bill's next payment: the person sets the total, raising or lowering it. */
function SetHeldView({
  itemId,
  kind,
  name,
  heldCents: liveHeldCents,
  coverNote: liveCoverNote = null,
  progressNote: liveProgressNote = null,
  paymentCents = null,
  lateDueOns: liveLateDueOns = [],
  nextDueOn: liveNextDueOn = null,
  account: passedAccount,
  accountId,
  today,
  onSeeToMove,
  onBack,
}: SetHeldViewProps) {
  const { user } = useAuth();
  const { addToast } = useToast();
  const { isHidden } = useValuesHidden();
  const mask = useMaskedText();
  const undoMove = useUndoTransfer();
  const liveInputs = useAppSelector(selectBalanceInputs);
  const level = useAppSelector(selectLevel);
  const homeFreeCents = useAppSelector(selectFreeToSpend);
  const isLink = level === 'link';
  const accounts = useAppSelector(selectAccounts);
  const itemLooks = useAppSelector(selectItemLooks);
  const mainAccountId = useAppSelector(selectMainAccountId);
  const liveShares = useAppSelector((state) =>
    selectAccountSharesWaiting(state, today),
  );
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));
  const goals = useAppSelector((state) => selectGoals(state, today));
  // The save shows its result in the store at once; the form keeps the figures it asked about until it closes or the save fails.
  const [frozen, setFrozen] = useState<{
    heldCents: Cents;
    shares: typeof liveShares;
    inputs: typeof liveInputs;
    coverNote: string | null;
    progressNote: string | null;
    lateDueOns: number[];
    nextDueOn: number | null;
    lateBefore: LateBillSplit | null;
    latePreview: LateBillSplit | null;
    freePreview: FreeMovePreview | null;
  } | null>(null);
  const heldCents = frozen?.heldCents ?? liveHeldCents;
  const shares = frozen?.shares ?? liveShares;
  const inputs = frozen?.inputs ?? liveInputs;
  const coverNote = frozen === null ? liveCoverNote : frozen.coverNote;
  const progressNote = frozen === null ? liveProgressNote : frozen.progressNote;
  const lateDueOns = frozen?.lateDueOns ?? liveLateDueOns;
  const nextDueOn = frozen === null ? liveNextDueOn : frozen.nextDueOn;
  // The account's own share of Free to Spend is what in it can still be moved, the same figure Move money reads.
  const ownShare =
    accountId === null
      ? undefined
      : shares.accounts.find((entry) => entry.accountId === accountId);
  const account =
    passedAccount === null || ownShare === undefined
      ? passedAccount
      : { ...passedAccount, spareCents: ownShare.freeCents };
  const ownFreeCents = ownShare?.freeCents ?? null;
  const [moveId] = useState(newTransferMoveId);
  const isBill = kind === 'bill';
  const [openingAmount] = useState(() =>
    isHidden || heldCents < 0 ? '' : centsToInputValue(heldCents),
  );
  const [amount, setAmount] = useState(openingAmount);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [isFoldOpen, setIsFoldOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState<{
    code: string | null;
    route: MoveRoute;
    money: string;
  } | null>(null);
  const [picked, setPicked] = useState<{
    choice: string;
    isRaising: boolean;
  } | null>(null);
  const requestBack = useDiscardGuard({
    isDirty: saved === null && (amount !== openingAmount || picked !== null),
    isBusy: isSaving,
    onClose: onBack,
  });

  const parsed = parseMoneyToCents(amount);
  const target =
    parsed !== null && parsed >= 0 && parsed <= MAX_PURCHASE_CENTS
      ? parsed
      : null;
  const difference = target === null ? 0 : target - heldCents;
  const cents = Math.abs(difference);
  const isRaising = difference > 0;
  const accountLock =
    account === null
      ? null
      : getLock(account.spareCents, cents, isHidden, SET_HELD_WORDS.accountIn);
  // What a counted account has not set aside is the same money as Free to Spend, so Free to Spend is offered only once the account can't cover it.
  const isFreeShown =
    !account?.isCounted || (isRaising && !isHidden && accountLock !== null);
  const money = formatCents(cents);
  const before = deriveBalances(inputs);
  const getFigure = (
    spareCents: Cents | null,
    word: (amount: string) => string,
  ) => (spareCents === null ? null : word(formatCents(spareCents)));
  const ownOptions: Option[] = [
    ...(account === null
      ? []
      : [
          {
            key: 'account',
            title: isRaising
              ? SET_HELD_WORDS.accountIn.title(account.name)
              : SET_HELD_WORDS.accountOut.title(account.name),
            body: isRaising
              ? SET_HELD_WORDS.accountIn.body(
                  money,
                  account.spareCents === null
                    ? ''
                    : formatCents(account.spareCents),
                  account.isCounted,
                )
              : SET_HELD_WORDS.accountOut.body(account.isCounted),
            figure: getFigure(account.spareCents, SET_HELD_WORDS.figureFree),
            lock: isRaising ? accountLock : null,
            spareCents: account.spareCents,
            name: account.name,
            accountId,
          },
        ]),
    ...(isLink
      ? []
      : [
          {
            key: 'outside',
            ...(isBill && isRaising
              ? BILL_SET_ASIDE_WORDS.outsideIn
              : isRaising
                ? SET_HELD_WORDS.outsideIn
                : SET_HELD_WORDS.outsideOut),
            figure: null,
            lock: null,
            spareCents: null,
            name: '',
          },
        ]),
    ...(!isFreeShown
      ? []
      : [
          {
            key: 'free',
            title: isRaising
              ? SET_HELD_WORDS.freeOut.title
              : SET_HELD_WORDS.freeIn.title,
            body: (isRaising ? SET_HELD_WORDS.freeOut : SET_HELD_WORDS.freeIn)
              .body,
            figure: null,
            lock: null,
            spareCents: null,
            name: '',
          },
        ]),
  ];
  const describeOther = (
    spareCents: Cents | null,
    words: typeof SET_HELD_WORDS.otherFree | typeof SET_HELD_WORDS.otherItem,
    amount: (spare: string) => string,
    figureWord: (amount: string) => string,
  ) => ({
    body:
      !isRaising || spareCents === null
        ? words.to(money)
        : amount(formatCents(spareCents)),
    figure: getFigure(spareCents, figureWord),
    lock: isRaising ? getLock(spareCents, cents, isHidden, words) : null,
    spareCents,
  });
  const places = [
    ...envelopes.map(({ item, version }) => ({
      id: item.id,
      name: version.payload.name,
    })),
    ...goals
      .filter(({ version }) => version.payload.state !== 'paused')
      .map(({ item, version }) => ({
        id: item.id,
        name: version.payload.name,
      })),
  ].filter((place) => place.id !== itemId);
  const groups: OtherGroup[] =
    accountId === null
      ? []
      : accounts
          .filter((other) => other.id !== accountId)
          .map((other) => {
            const share = shares.accounts.find(
              (entry) => entry.accountId === other.id,
            );
            const freeOptions =
              share === undefined
                ? []
                : [
                    {
                      key: `free:${other.id}`,
                      title: other.name,
                      accountId: other.id,
                      ...describeOther(
                        share.freeCents,
                        SET_HELD_WORDS.otherFree,
                        (free) => SET_HELD_WORDS.otherFree.from(money, free),
                        SET_HELD_WORDS.figureFree,
                      ),
                      name: SET_HELD_WORDS.freeInAccount(other.name),
                      place: {
                        accountId: other.id,
                        itemId: null,
                        name: SET_HELD_WORDS.freeInAccount(other.name),
                        spareCents: share.freeCents,
                      },
                    },
                  ];
            const itemOptions = places
              .filter(
                (place) =>
                  getKeptInAccountId(place.id, accounts, mainAccountId) ===
                  other.id,
              )
              .map((place) => {
                const spareCents = Math.max(
                  0,
                  before.assignedByItem[place.id] ?? 0,
                );
                return {
                  key: `item:${place.id}`,
                  title: place.name,
                  accountId: other.id,
                  itemId: place.id,
                  line: SET_HELD_WORDS.keptIn(other.name),
                  ...describeOther(
                    spareCents,
                    SET_HELD_WORDS.otherItem,
                    (held) => SET_HELD_WORDS.otherItem.from(money, held),
                    SET_HELD_WORDS.figureHeld,
                  ),
                  name: place.name,
                  place: {
                    accountId: other.id,
                    itemId: place.id,
                    name: place.name,
                    spareCents,
                  },
                };
              });
            return {
              accountId: other.id,
              options: [...freeOptions, ...itemOptions],
            };
          })
          .filter((group) => group.options.length > 0);
  const options: Option[] = [
    ...ownOptions,
    ...groups.flatMap((group) => group.options),
  ];
  const source =
    picked?.isRaising === isRaising &&
    options.some((option) => option.key === picked.choice)
      ? picked.choice
      : null;
  const place =
    groups
      .flatMap((group) => group.options)
      .find((option) => option.key === source)?.place ?? null;
  const fromId = isRaising ? (place?.itemId ?? null) : itemId;
  const toId = isRaising ? itemId : (place?.itemId ?? null);
  const placeAccountId = place?.accountId ?? null;
  const route = getAccountMoveRoute(
    level,
    isRaising ? placeAccountId : accountId,
    isRaising ? accountId : placeAccountId,
  );
  const isOutside =
    place === null &&
    (source === 'outside' || (source === 'account' && !account?.isCounted));
  const getSourceQuestion = () => {
    if (isBill)
      return isRaising
        ? BILL_SET_ASIDE_WORDS.sourceQuestion
        : BILL_SET_ASIDE_WORDS.sourceBack;
    return isRaising ? SET_HELD_WORDS.sourceIn : SET_HELD_WORDS.sourceOut;
  };
  const chosen = options.find((option) => option.key === source) ?? null;
  const isSourceLocked = chosen?.lock != null;
  const isSourceUnchecked =
    isRaising &&
    isHidden &&
    chosen !== null &&
    chosen.spareCents !== null &&
    chosen.spareCents < cents;
  const getAmountBlocker = () => {
    if (target === null)
      return isBill
        ? BILL_SET_ASIDE_WORDS.needsAmount
        : SET_HELD_WORDS.needsAmount;
    if (difference !== 0) return null;
    return isBill ? BILL_SET_ASIDE_WORDS.unchanged : SET_HELD_WORDS.unchanged;
  };
  const amountBlocker = getAmountBlocker();
  const getSourceBlocker = () => {
    if (source === null || isSourceLocked)
      return isRaising
        ? SET_HELD_WORDS.needsSourceRaise
        : SET_HELD_WORDS.needsSourceLower;
    return isSourceUnchecked
      ? SET_HELD_WORDS.showToCheck(chosen?.name ?? '')
      : null;
  };
  const blocker = amountBlocker ?? getSourceBlocker();

  const move: OpenMove = {
    id: moveId,
    kind: 'transfer',
    date: today,
    refId: itemId,
    reversesMoveId: null,
    createdAt: today,
    payload: { fromId, toId, cents, note: null, isOutside, route },
  };
  const after =
    blocker === null
      ? deriveBalances({ ...inputs, moves: withMove(inputs.moves, move) })
      : before;
  const isLate = lateDueOns.length > 0;
  const runway = useAppSelector((state) => (isLate ? state.runway : null));
  const store = useStore<RootState>();
  const getFreePreview = () =>
    blocker === null ? previewFreeMove(store.getState(), [move], today) : null;
  const freePreview = frozen === null ? getFreePreview() : frozen.freePreview;
  const shortNote = describeShort(freePreview?.short ?? [], isHidden);
  const splitOf = (state: RootState) =>
    getLateBillSplit(
      itemId,
      selectBillFillFacts(state, today, null),
      lateDueOns,
      nextDueOn,
    );
  const liveLateBefore =
    isLate && runway !== null ? splitOf(store.getState()) : null;
  const lateBefore = frozen === null ? liveLateBefore : frozen.lateBefore;
  // Only the amount decides the split, so it is said before a source is picked.
  const getLatePreview = () =>
    lateBefore !== null && amountBlocker === null
      ? splitOf(
          stateWithMoves(store.getState(), [
            {
              id: moveId,
              kind: 'transfer',
              date: today,
              refId: itemId,
              reversesMoveId: null,
              createdAt: today,
              payload: {
                fromId: isRaising ? null : itemId,
                toId: isRaising ? itemId : null,
                cents,
                note: null,
                isOutside: false,
                route: null,
              },
            },
          ]),
        )
      : null;
  const latePreview = frozen === null ? getLatePreview() : frozen.latePreview;
  const lastUpcoming = latePreview?.upcoming.at(-1);
  const overCents =
    lastUpcoming !== undefined
      ? lastUpcoming.heldCents - lastUpcoming.totalCents
      : lateBefore === null && paymentCents !== null && target !== null
        ? target - paymentCents
        : 0;
  const figure = (value: Cents) =>
    kind !== 'envelope'
      ? formatCents(value)
      : describeEnvelopeFigure('track', value).value;
  const change = (from: Cents, to: Cents) => `${figure(from)} → ${figure(to)}`;
  const getFreeChange = () => {
    if (place !== null && place.itemId === null) {
      return place.spareCents === null
        ? null
        : { name: place.name, spare: place.spareCents };
    }
    const ownAccount = accounts.find((entry) => entry.id === accountId);
    return (source === 'account' || source === 'free') &&
      place === null &&
      ownAccount !== undefined &&
      ownFreeCents !== null
      ? {
          name: SET_HELD_WORDS.freeInAccount(ownAccount.name),
          spare: ownFreeCents,
        }
      : null;
  };
  const freeChange = getFreeChange();
  const freeIn = (spare: Cents) =>
    `${formatCents(spare)} → ${formatCents(spare + (isRaising ? -cents : cents))}`;
  // With nothing there to take, no chip offers "Up to $0.00" beside a field that accepts more.
  const upTo = (spare: Cents) => (spare > 0 ? heldCents + spare : null);
  const getMaxHeld = () => {
    if (place !== null && isRaising)
      return place.spareCents === null ? null : upTo(place.spareCents);
    if (account !== null)
      return account.isCounted && account.spareCents !== null
        ? upTo(account.spareCents)
        : null;
    return before.hasMoney ? upTo(homeFreeCents) : null;
  };
  const getBelowZeroNote = () => {
    if (!isRaising || blocker !== null || isHidden) return null;
    if (freeChange !== null && freeChange.spare - cents < 0)
      return SET_HELD_WORDS.belowZero(freeChange.name);
    return source === 'free' && (freePreview?.freeAfterCents ?? 0) < 0
      ? SET_HELD_WORDS.belowZero(MOVE_WORDS.freeToSpend)
      : null;
  };
  const belowZeroNote = getBelowZeroNote();
  const maxHeldCents = getMaxHeld();
  const rows =
    blocker !== null || target === null
      ? []
      : [
          isBill
            ? {
                name: BILL_SET_ASIDE_WORDS.setAside(name),
                text: change(heldCents, target),
              }
            : { name, text: change(heldCents, target) },
          ...(before.hasMoney &&
          after.moneyOnHandCents !== before.moneyOnHandCents
            ? [
                {
                  name: SET_HELD_WORDS.moneyOnHand,
                  text: change(before.moneyOnHandCents, after.moneyOnHandCents),
                },
              ]
            : []),
          ...(before.hasMoney &&
          freePreview !== null &&
          freePreview.freeAfterCents !== freePreview.freeBeforeCents
            ? [
                {
                  name: MOVE_WORDS.freeToSpendNow,
                  text: change(
                    freePreview.freeBeforeCents,
                    freePreview.freeAfterCents,
                  ),
                },
              ]
            : []),
          ...(freeChange === null
            ? []
            : [{ name: freeChange.name, text: freeIn(freeChange.spare) }]),
        ];

  // The figure the tap changes most sits over the buttons, where the pills can't push it off screen.
  const footRow =
    rows.find((row) => row.name === MOVE_WORDS.freeToSpendNow) ?? rows.at(0);
  const listRows = rows.filter((row) => row !== footRow);

  const getFreeName = () => {
    if (place !== null) return place.name;
    return source === 'account' && account !== null
      ? account.name
      : MOVE_WORDS.freeToSpend;
  };

  const save = async () => {
    if (isSavingRef.current || !user || blocker !== null) return;
    if (!navigator.onLine) {
      setError(MOVE_WORDS.offline);
      return;
    }
    const free = getFreeName();
    const isNamed = source !== 'outside';
    const fromName = isRaising ? free : name;
    const toName = isRaising ? name : free;
    const undoText = isNamed
      ? MOVE_WORDS.undone(money, fromName, toName)
      : isRaising
        ? SET_HELD_WORDS.undoneOutsideIn(money, name)
        : SET_HELD_WORDS.undoneOutsideOut(money, name);
    const summary = isNamed
      ? MOVE_WORDS.summary(money, fromName, toName)
      : isRaising
        ? SET_HELD_WORDS.summaryOutsideIn(money, name)
        : SET_HELD_WORDS.summaryOutsideOut(money, name);
    isSavingRef.current = true;
    setError(null);
    setRawError(null);
    setIsSaving(true);
    setFrozen({
      heldCents,
      shares,
      inputs,
      coverNote,
      progressNote,
      lateDueOns,
      nextDueOn,
      lateBefore,
      latePreview,
      freePreview,
    });
    try {
      const encryption = await getRunwayEncryption(user.uid);
      const date = await moveLeftover(user.uid, encryption, {
        moveId,
        fromId,
        toId,
        cents,
        isOutside,
        route,
        leftCents: isRaising ? (place?.spareCents ?? heldCents) : heldCents,
        note: null,
        summary,
        undoText,
      });
      addToast({
        title:
          latePreview !== null
            ? mask(describeLateToast(latePreview, isRaising, money))
            : isBill && !isHidden
              ? (isRaising
                  ? BILL_SET_ASIDE_WORDS.moved
                  : BILL_SET_ASIDE_WORDS.movedBack)(money, name)
              : SET_HELD_WORDS.moved(name),
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: MOVE_WORDS.undo,
          onClick: () =>
            void undoMove({
              moveId,
              bill: null,
              cost: null,
              date,
              fromId,
              toId,
              cents,
              note: null,
              isOutside,
              route,
              undoText,
            }),
        },
      });
      if (route === null) onBack();
      else
        setSaved({
          code: getHolderMoveCode(moveId, route, accounts),
          route,
          money,
        });
    } catch (saveError) {
      setRawError(
        saveError instanceof Error ? saveError.message : String(saveError),
      );
      setError(
        isOfflineFailure(saveError)
          ? MOVE_WORDS.offline
          : getErrorMessage(saveError, MOVE_WORDS.failed),
      );
      setFrozen(null);
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const needle = query.trim().toLowerCase();
  const matches = (option: Option) =>
    needle === '' ||
    option.title.toLowerCase().includes(needle) ||
    option.name.toLowerCase().includes(needle) ||
    (option.line ?? '').toLowerCase().includes(needle);
  const ownOrdered = isBill
    ? [
        ...ownOptions.filter((option) => option.key === 'free'),
        ...ownOptions.filter((option) => option.key !== 'free'),
      ]
    : ownOptions;
  const usableOwn = ownOrdered.filter(
    (option) => option.lock === null && matches(option),
  );
  const usableGroups = groups
    .map((group) => ({
      ...group,
      options: group.options.filter(
        (option) => option.lock === null && matches(option),
      ),
    }))
    .filter((group) => group.options.length > 0);
  const lockedOptions = options.filter(
    (option) => option.lock !== null && matches(option),
  );
  const isSearchShown =
    options.filter((option) => option.lock === null).length >=
    RUNWAY_SEARCH_THRESHOLD;
  const getLine = (option: Option) => {
    if (option.line != null) return option.line;
    const bank = accounts.find((entry) => entry.id === option.accountId);
    return bank === undefined ? null : toAccountChoice(bank).line;
  };
  const renderMark = (option: Option) => {
    if (option.itemId != null) {
      const emoji = itemLooks.get(option.itemId)?.emoji ?? null;
      return (
        <span className='bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg text-base leading-none font-semibold'>
          {emoji ?? Array.from(option.title.trim())[0]?.toUpperCase() ?? ''}
        </span>
      );
    }
    const bank =
      option.accountId == null
        ? null
        : (accounts.find((entry) => entry.id === option.accountId) ?? null);
    if (bank !== null) {
      return (
        <span className='flex size-8 shrink-0 items-center justify-center [&>*]:size-8!'>
          <BankBadge name={bank.institution} linkId={bank.linkId} />
        </span>
      );
    }
    const Icon = option.key === 'outside' ? LogIn : Wallet;
    return (
      <span className='bg-accent text-accent-foreground flex size-8 shrink-0 items-center justify-center rounded-lg'>
        <Icon className='size-4' aria-hidden='true' />
      </span>
    );
  };

  const renderOption = (option: Option) => {
    const isChosen = source === option.key;
    const line = getLine(option);
    return (
      <Button
        key={option.key}
        type='button'
        variant='tertiary'
        aria-pressed={isChosen}
        disabled={isSaving}
        className={join(
          'text-foreground! border-border h-auto min-h-11 w-full flex-wrap items-center justify-start gap-x-3 gap-y-1 rounded-2xl border px-3! py-1.5! text-left font-normal whitespace-normal transition-none',
          isChosen &&
            'bg-accent! shadow-[inset_0_0_0_1.5px_var(--color-primary)]',
        )}
        onClick={() => setPicked({ choice: option.key, isRaising })}
      >
        {renderMark(option)}
        <span className='min-w-0 flex-1'>
          <span className='block text-[15px] leading-[1.125rem] font-medium break-words'>
            {option.title}
          </span>
          {line !== null && (
            <span className='text-muted-foreground block text-[13px] leading-[1.125rem] break-words'>
              {line}
            </span>
          )}
        </span>
        {option.figure !== null && (
          <span className='shrink-0 text-sm font-medium whitespace-nowrap tabular-nums'>
            <MaskedText>{option.figure}</MaskedText>
          </span>
        )}
        {isChosen && (
          <Check className='text-primary size-4 shrink-0' aria-hidden='true' />
        )}
        {isChosen && option.body !== '' && (
          <span className='text-muted-foreground order-last block w-full basis-full pb-0.5 pl-11 text-[13px] leading-[1.125rem]'>
            <MaskedText>{option.body}</MaskedText>
          </span>
        )}
      </Button>
    );
  };

  if (saved !== null) {
    return (
      <MoveSavedView
        route={saved.route}
        code={saved.code}
        money={saved.money}
        items={place?.itemId == null ? [name] : [place.name, name]}
        onSeeToMove={onSeeToMove}
        onDone={onBack}
      />
    );
  }

  return (
    <div className='flex flex-1 flex-col gap-2 [&_.form-footer]:mt-auto'>
      <BackLink onBack={requestBack} />
      <h3 className='sr-only'>
        {isBill ? BILL_SET_ASIDE_WORDS.title(name) : SET_HELD_WORDS.title(name)}
      </h3>
      {progressNote !== null && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{progressNote}</MaskedText>
        </p>
      )}
      {lateBefore !== null && (
        <p
          className={join(
            'text-sm font-medium',
            isLateShort(lateBefore) && !isHidden
              ? 'text-(--runway-warning-ink)'
              : 'text-foreground',
          )}
        >
          {isLateShort(lateBefore) && !isHidden && (
            <TriangleAlert
              className='mr-1.5 inline-block h-4 w-4 align-[-3px]'
              aria-hidden='true'
            />
          )}
          {isHidden ? (
            LATE_BILL_WORDS.rowShort(
              lateBefore.count,
              formatDateOrdinalUTC(lateBefore.firstDueOn),
              null,
            )
          ) : (
            <MaskedText>{describeLateBill(lateBefore)}</MaskedText>
          )}
        </p>
      )}
      {coverNote !== null && lateBefore === null && (
        <p className='text-muted-foreground text-sm'>
          <MaskedText>{coverNote}</MaskedText>
        </p>
      )}
      <ClearOfFooter>
        <AmountHero
          label={
            lateBefore !== null
              ? describeLateLabel(lateBefore)
              : isBill
                ? BILL_SET_ASIDE_WORDS.amount
                : SET_HELD_WORDS.amount
          }
          value={amount}
          onChange={setAmount}
          disabled={isSaving}
        />
      </ClearOfFooter>
      {!isSaving && (
        <div className='flex justify-center'>
          <AvailableChip
            cents={maxHeldCents}
            words={AVAILABLE_WORDS.upTo}
            onUse={setAmount}
            current={amount}
          />
        </div>
      )}
      {latePreview !== null && (
        <dl className='space-y-1 text-sm' aria-live='polite'>
          <dt className='text-muted-foreground'>{LATE_BILL_WORDS.after}</dt>
          {describeLateRows(latePreview).map((row) => (
            <dd key={row.key} className='flex justify-between gap-3'>
              <span>{row.name}</span>
              <span className='font-medium tabular-nums'>
                <MaskedText>{row.text}</MaskedText>
              </span>
            </dd>
          ))}
        </dl>
      )}
      {isBill && !isHidden && overCents > 0 && (
        <p className='text-muted-foreground text-center text-sm'>
          {BILL_SET_ASIDE_WORDS.overPayment(formatCents(overCents))}
        </p>
      )}
      {!isBill && heldCents < 0 && target !== 0 && (
        <div className='flex justify-center'>
          <RevealChip
            onClick={() => {
              setAmount(centsToInputValue(0));
              setPicked({ choice: 'free', isRaising: true });
            }}
          >
            {SET_HELD_WORDS.toZero}
          </RevealChip>
        </div>
      )}
      {amountBlocker === null && (
        <>
          <p className='text-foreground text-[15px] font-medium'>
            {getSourceQuestion()}
          </p>
          {isSearchShown && (
            <SearchInput
              className='[@media(max-height:600px)]:hidden'
              value={query}
              onChange={setQuery}
              placeholder={SET_HELD_WORDS.searchSources}
            />
          )}
          <div className='flex flex-col gap-2'>
            {usableOwn.map(renderOption)}
          </div>
          {usableGroups.length > 0 && (
            <div className='flex flex-col gap-2'>
              {[
                ...usableGroups.flatMap((group) =>
                  group.options.filter(
                    (option) => option.place.itemId === null,
                  ),
                ),
                ...usableGroups.flatMap((group) =>
                  group.options.filter(
                    (option) => option.place.itemId !== null,
                  ),
                ),
              ].map(renderOption)}
            </div>
          )}
          {needle !== '' &&
            usableOwn.length + usableGroups.length + lockedOptions.length ===
              0 && (
              <p className='text-muted-foreground text-sm'>
                {SET_HELD_WORDS.noMatch}
              </p>
            )}
          {lockedOptions.length > 0 && (
            <div className='flex flex-col gap-2'>
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                aria-expanded={isFoldOpen}
                className='text-muted-foreground! h-auto min-h-10 w-fit gap-1 px-1 text-sm font-medium'
                onClick={() => setIsFoldOpen(!isFoldOpen)}
              >
                {SET_HELD_WORDS.cantCover(lockedOptions.length)}
                <ChevronDown
                  className={join('size-4', isFoldOpen && 'rotate-180')}
                  aria-hidden='true'
                />
              </Button>
              {isFoldOpen &&
                lockedOptions.map((option) => (
                  <div
                    key={option.key}
                    className='border-border text-muted-foreground flex min-h-12 items-center gap-3 rounded-2xl border border-dashed px-3 py-2'
                  >
                    <span className='opacity-60'>{renderMark(option)}</span>
                    <span className='min-w-0 flex-1'>
                      <span className='block text-[15px] leading-[1.125rem] font-medium break-words'>
                        {option.title}
                      </span>
                      <span className='block text-[13px] leading-[1.125rem]'>
                        <MaskedText>
                          {[getLine(option), option.lock]
                            .filter((part) => part !== null)
                            .join(' · ')}
                        </MaskedText>
                      </span>
                    </span>
                    <Lock className='size-4 shrink-0' aria-hidden='true' />
                  </div>
                ))}
            </div>
          )}
        </>
      )}
      {listRows.length > 0 && (
        <ul
          aria-label='What changes'
          className='border-border divide-border bg-card divide-y rounded-2xl border'
        >
          {listRows.map((row) => (
            <li key={row.name} className='px-3 py-2 text-sm'>
              <p className='flex items-baseline justify-between gap-3'>
                <span className='min-w-0 break-words'>{row.name}</span>
                <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                  <MaskedText>{row.text}</MaskedText>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {belowZeroNote !== null && (
        <p role='status' className='text-muted-foreground text-sm'>
          {belowZeroNote}
        </p>
      )}
      {shortNote !== null && (
        <p role='status' className='text-destructive text-sm'>
          {shortNote}
        </p>
      )}
      {rawError !== null && <DebugDetails message={rawError} />}
      <ModalFooterActions
        top={
          footRow && (
            <p className='mb-2 flex items-baseline justify-between gap-3 text-sm'>
              <span className='min-w-0'>{footRow.name}</span>
              <span className='shrink-0 font-medium whitespace-nowrap tabular-nums'>
                <MaskedText>{footRow.text}</MaskedText>
              </span>
            </p>
          )
        }
        note={error ?? blocker}
        cancelAction={
          <Button
            type='button'
            variant='secondary'
            onClick={requestBack}
            disabled={isSaving}
          >
            Cancel
          </Button>
        }
        rightActions={
          <Button
            type='button'
            className='whitespace-nowrap max-sm:px-3'
            loading={isSaving}
            disabled={isSaving || blocker !== null}
            onClick={() => void save()}
          >
            {isBill ? BILL_SET_ASIDE_WORDS.action : SET_HELD_WORDS.action}
          </Button>
        }
      />
    </div>
  );
}

export default SetHeldView;
