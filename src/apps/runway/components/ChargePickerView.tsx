import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronRight, Landmark, SearchX } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import BackLink from '@/components/BackLink';
import InlineNotice from '@/components/InlineNotice';
import EmptyCard from '@/components/EmptyCard';
import FormSheet from '@/components/FormSheet';
import SearchInput from '@/components/SearchInput';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import { ActionTitle } from '@apps/runway/components/ActionSection';
import ItemRow from '@apps/runway/components/ItemRow';
import { BankChoiceList } from '@apps/runway/components/AccountPicker';
import BankBadge from '@apps/runway/components/BankBadge';
import PurchaseMark from '@apps/runway/components/PurchaseMark';
import {
  ACCOUNT_WORDS,
  AUTO_PAY_WORDS,
  BILL_PAY_WORDS,
  RUNWAY_SEARCH_THRESHOLD,
} from '@apps/runway/constants';
import { getPullAccounts } from '@apps/runway/engine/accounts';
import { isCardFeeBill } from '@apps/runway/engine/cardFees';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { resolveCurrentOrNext } from '@apps/runway/engine/resolve';
import { usePlanBulk } from '@apps/runway/hooks/usePlanBulk';
import {
  useChargeCandidates,
  usePickCharge,
  useSnoozeCharge,
} from '@apps/runway/hooks/useAutoPay';
import {
  selectAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import type {
  BillSealed,
  BillVersion,
  DateOnly,
  OpenPurchase,
} from '@apps/runway/types';
import {
  toAccountChoice,
  toCardChoice,
  type BankChoice,
} from '@apps/runway/utils/accountText';
import { EMAIL_WORDS } from './emailWords';
import { getCardName } from '@apps/runway/utils/cardText';

interface ChargeListProps {
  /** Left out where the sheet around the list already names the question. */
  title?: string;
  candidates: readonly OpenPurchase[];
  emptyText: string;
  searchPlaceholder: string;
  getMatchWord: (purchase: OpenPurchase) => string | null;
  /** Says where a charge sits now, under its name. */
  getWhere?: (purchase: OpenPurchase) => string | null;
  /** Resolves true once the charge is picked. */
  onPick: (purchase: OpenPurchase) => Promise<boolean>;
  onDone: () => void;
  /** Sits under the title, above the search: what the list is drawn from. */
  scope?: ReactNode;
  /** Sits between the search and the list. */
  lead?: ReactNode;
  /** Sits under the list. */
  foot?: ReactNode;
}

/** Charges to pick from, with a search once the list is long; each row is one tap from being picked. */
export function ChargeList({
  title,
  candidates,
  emptyText,
  searchPlaceholder,
  getMatchWord,
  getWhere,
  onPick,
  onDone,
  scope,
  lead,
  foot,
}: ChargeListProps) {
  const cards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAccounts);
  const [query, setQuery] = useState('');
  const isPicking = useRef(false);

  const getName = (purchase: OpenPurchase) =>
    purchase.label?.trim() ||
    purchase.merchant?.trim() ||
    AUTO_PAY_WORDS.noMerchant;
  const getSource = (purchase: OpenPurchase) => {
    const card = cards.find((entry) => entry.id === purchase.paidByCardId);
    return card
      ? getCardName(card, cards)
      : (accounts.find((entry) => entry.id === purchase.accountId)?.name ??
          null);
  };
  const isOneSource =
    new Set(candidates.map((purchase) => getSource(purchase))).size <= 1;
  const needle = query.trim().toLowerCase();
  const shown =
    needle === ''
      ? candidates
      : candidates.filter((purchase) =>
          `${getName(purchase)} ${getSource(purchase) ?? ''}`
            .toLowerCase()
            .includes(needle),
        );

  const choose = async (purchase: OpenPurchase) => {
    if (isPicking.current) return;
    isPicking.current = true;
    const isWritten = await onPick(purchase);
    isPicking.current = false;
    if (isWritten) onDone();
  };

  return (
    <div className='flex flex-col gap-4'>
      {title !== undefined && <ActionTitle>{title}</ActionTitle>}
      {scope}
      {candidates.length >= RUNWAY_SEARCH_THRESHOLD && (
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={searchPlaceholder}
        />
      )}
      {lead}
      {candidates.length === 0 ? (
        <EmptyCard icon={<SearchX className='size-5' />}>{emptyText}</EmptyCard>
      ) : (
        <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
          {shown.map((purchase) => (
            <ItemRow
              key={purchase.id}
              name={getName(purchase)}
              leading={
                <PurchaseMark
                  logo={purchase.merchantLogo ?? null}
                  domain={purchase.merchantDomain ?? null}
                  name={getName(purchase)}
                  emoji={null}
                />
              }
              detail={[
                AUTO_PAY_WORDS.pickRow(
                  formatDateOrdinalUTC(purchase.date),
                  isOneSource ? null : getSource(purchase),
                ),
                purchase.source === 'email' ? EMAIL_WORDS.fromEmail : null,
                getWhere?.(purchase) ?? null,
              ]
                .filter((part) => part !== null)
                .join(' · ')}
              figure={formatCents(purchase.amountCents)}
              figureWord={getMatchWord(purchase)}
              isAction
              onOpen={() => void choose(purchase)}
              ariaLabel={`${getName(purchase)}. Pick this charge`}
            />
          ))}
        </ul>
      )}
      {foot}
    </div>
  );
}

interface ChargePickerViewProps {
  billId: string;
  billName: string;
  dueOn: DateOnly;
  /** Called once a charge is matched or the question is put off. */
  onDone: () => void;
  /** Draws a Back chip over the list, for a picker swapped into another view. */
  onBack?: () => void;
}

const scrollToTop = (node: HTMLDivElement | null) =>
  node?.scrollIntoView({ block: 'start' });

const CARD_LINE = (lastFour: string | null) =>
  lastFour
    ? ACCOUNT_WORDS.withLastFour(BILL_PAY_WORDS.cardDetail, lastFour)
    : BILL_PAY_WORDS.cardDetail;

/** Where a bill is charged, as the rows that can be picked: its cards (live, or the one it names) and every account bills pull from. */
function useChargeSources(billId: string, cardId: string | null) {
  const allCards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAccounts);
  const bill = useAppSelector((state) =>
    resolveCurrentOrNext(
      state.runway.versions.filter(
        (version): version is BillVersion => version.kind === 'bill',
      ),
      billId,
      todayAsUtcDate(),
    ),
  )?.payload;
  const { cardIds, pulls, choices } = useMemo(() => {
    const cards = allCards.filter(
      (card) => card.archivedAt === null || card.id === cardId,
    );
    const pullAccounts = getPullAccounts(accounts);
    return {
      cardIds: new Set(cards.map((card) => card.id)),
      pulls: pullAccounts,
      choices: [
        ...cards.map((card) =>
          toCardChoice(
            card,
            getCardName(card, allCards),
            CARD_LINE(card.lastFour ?? null),
          ),
        ),
        ...pullAccounts.map(toAccountChoice),
      ] as BankChoice[],
    };
  }, [allCards, accounts, cardId]);
  const toPayload = (payload: BillSealed, id: string): BillSealed => {
    const isCard = cardIds.has(id);
    const isOnlyPull = pulls.length === 1 && pulls[0].id === id;
    return {
      ...payload,
      paidByCardId: isCard ? id : null,
      accountId: isCard || isOnlyPull ? null : id,
    };
  };
  return {
    choices,
    cardIds,
    toPayload,
    isLocked: bill === undefined || isCardFeeBill(bill),
  };
}

/** The charges near a payment's due day, to pick the one that was it, from the card or account the bill is charged to, which can be changed from here. */
function ChargePickerView({
  billId,
  billName,
  dueOn,
  onDone,
  onBack,
}: ChargePickerViewProps) {
  const { candidates, payment, source, rankFor } = useChargeCandidates(
    billId,
    dueOn,
  );
  const pickCharge = usePickCharge();
  const snooze = useSnoozeCharge();
  const bulk = usePlanBulk('bills');
  const [isChoosing, setIsChoosing] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const sourceId = source?.cardId ?? source?.accountId ?? null;
  const sources = useChargeSources(billId, source?.cardId ?? null);
  const shownSource =
    sources.choices.find((choice) => choice.id === sourceId) ?? null;
  const due = formatDateOrdinalUTC(dueOn);
  const canChange = !sources.isLocked && sources.choices.length > 1;
  const isEmpty = candidates.length === 0;
  const { choices, cardIds } = sources;
  const elsewhere = useMemo(
    () =>
      !canChange || !isEmpty
        ? null
        : (choices
            .filter((choice) => choice.id !== sourceId)
            .map((choice) => ({
              choice,
              count: (cardIds.has(choice.id)
                ? rankFor(choice.id, null)
                : rankFor(null, choice.id)
              ).length,
            }))
            .filter((entry) => entry.count > 0)
            .sort((a, b) => b.count - a.count)[0] ?? null),
    [canChange, isEmpty, choices, cardIds, sourceId, rankFor],
  );
  const openChooser = (isOpen: boolean) => {
    setSourceError(null);
    setIsChoosing(isOpen);
  };

  const getMatchWord = (purchase: OpenPurchase) => {
    if (!payment) return null;
    if (payment.lowCents === payment.highCents) {
      return purchase.amountCents === payment.lowCents
        ? AUTO_PAY_WORDS.pickSameAmount
        : null;
    }
    return purchase.amountCents >= payment.lowCents &&
      purchase.amountCents <= payment.highCents
      ? AUTO_PAY_WORDS.pickInRange
      : null;
  };

  const chooseSource = async (id: string) => {
    if (id === sourceId) {
      openChooser(false);
      return;
    }
    const name = sources.choices.find((choice) => choice.id === id)?.name;
    const plans = bulk.plan([{ itemId: billId, name: billName }], (payload) =>
      'timing' in payload ? sources.toPayload(payload, id) : payload,
    );
    if (plans.length === 0) {
      setSourceError(AUTO_PAY_WORDS.sourceUnchanged);
      setIsChoosing(true);
      return;
    }
    const failed = await bulk.run(plans, {
      title: AUTO_PAY_WORDS.sourceSaved(billName, name ?? ''),
    });
    if (failed === null) {
      setSourceError(AUTO_PAY_WORDS.sourceFailed);
      setIsChoosing(true);
      return;
    }
    if (failed.length === 0) openChooser(false);
    else {
      setSourceError(AUTO_PAY_WORDS.sourceFailed);
      setIsChoosing(true);
    }
  };

  if (isChoosing) {
    return (
      <div className='flex scroll-mt-4 flex-col gap-4' ref={scrollToTop}>
        <BackLink onBack={() => openChooser(false)} />
        <div className='space-y-1'>
          <ActionTitle>{BILL_PAY_WORDS.title}</ActionTitle>
          <p className='text-muted-foreground text-sm'>
            {AUTO_PAY_WORDS.sourceSub}
          </p>
        </div>
        <BankChoiceList
          label={BILL_PAY_WORDS.label}
          choices={sources.choices}
          value={sourceId ?? ''}
          onChange={(id) => {
            if (!bulk.isWriting) void chooseSource(id);
          }}
        />
        {sourceError !== null && (
          <InlineNotice tone='warning'>{sourceError}</InlineNotice>
        )}
      </div>
    );
  }

  const getEmptyText = () => {
    if (shownSource === null) return AUTO_PAY_WORDS.pickNoSource;
    return AUTO_PAY_WORDS.pickEmpty(due);
  };

  const sourceLine = sources.isLocked
    ? AUTO_PAY_WORDS.sourceLocked
    : (shownSource?.line ?? null);
  const sourceMark = shownSource?.bank ? (
    <BankBadge name={shownSource.bank.name} linkId={shownSource.bank.linkId} />
  ) : (
    <span
      className='bg-muted text-muted-foreground grid size-10 shrink-0 place-items-center rounded-xl [&_svg]:size-4'
      aria-hidden='true'
    >
      <Landmark />
    </span>
  );
  const sourceText = (
    <span className='min-w-0 flex-1'>
      <span className='block truncate text-[15px] leading-5 font-medium'>
        {shownSource?.name ?? AUTO_PAY_WORDS.sourceNone}
      </span>
      {sourceLine !== null && (
        <span className='text-muted-foreground block truncate text-[13px] leading-[1.125rem]'>
          {sourceLine}
        </span>
      )}
    </span>
  );
  const sourceClass =
    'text-foreground! border-border flex h-auto min-h-14 w-full items-center justify-start gap-3 rounded-2xl border px-3! py-2! text-left font-normal whitespace-normal';
  const sourceRow = (
    <div className='space-y-1.5'>
      <p className='text-muted-foreground text-xs'>
        {AUTO_PAY_WORDS.sourceCaption}
      </p>
      {canChange ? (
        <Button
          type='button'
          variant='tertiary'
          aria-label={`${AUTO_PAY_WORDS.sourceCaption} ${shownSource?.name ?? AUTO_PAY_WORDS.sourceNone}. ${AUTO_PAY_WORDS.sourceChange}`}
          className={sourceClass}
          onClick={() => openChooser(true)}
        >
          {sourceMark}
          {sourceText}
          <ChevronRight
            className='text-muted-foreground size-4 shrink-0'
            aria-hidden='true'
          />
        </Button>
      ) : (
        <div className={sourceClass}>
          {sourceMark}
          {sourceText}
        </div>
      )}
    </div>
  );

  return (
    <div className='flex flex-col gap-4'>
      {onBack && <BackLink onBack={onBack} />}
      <ChargeList
        title={AUTO_PAY_WORDS.pickTitle(due)}
        candidates={candidates}
        emptyText={getEmptyText()}
        searchPlaceholder={AUTO_PAY_WORDS.pickSearch}
        getMatchWord={getMatchWord}
        onPick={(purchase) => pickCharge(purchase, billId, billName, dueOn)}
        onDone={onDone}
        scope={source !== null && sourceRow}
        foot={
          elsewhere !== null && (
            <div className='border-border space-y-3 rounded-2xl border p-3'>
              <p className='text-sm'>
                {AUTO_PAY_WORDS.pickElsewhere(
                  elsewhere.count,
                  elsewhere.choice.name,
                )}
              </p>
              <Button
                type='button'
                variant='secondary'
                className='w-full'
                disabled={bulk.isWriting}
                onClick={() => void chooseSource(elsewhere.choice.id)}
              >
                {AUTO_PAY_WORDS.pickSwitch(elsewhere.choice.name)}
              </Button>
            </div>
          )
        }
        lead={
          <Button
            type='button'
            variant='secondary'
            onClick={() => {
              snooze(billId, dueOn);
              onDone();
            }}
          >
            {AUTO_PAY_WORDS.notHereYet}
          </Button>
        }
      />
    </div>
  );
}

interface ChargePickerSheetProps extends Omit<ChargePickerViewProps, 'onDone'> {
  onClose: () => void;
}

/** The picker on its own, for Home's "To check" row. */
export function ChargePickerSheet({
  onClose,
  ...rest
}: ChargePickerSheetProps) {
  return (
    <FormSheet
      isOpen
      isDrawerWhenShort
      onClose={onClose}
      title={rest.billName}
      actions={<ValuesEyeButton />}
    >
      <ChargePickerView {...rest} onDone={onClose} />
    </FormSheet>
  );
}

export default ChargePickerView;
