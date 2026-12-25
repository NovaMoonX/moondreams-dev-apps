import { useState, type ReactNode } from 'react';
import { CalendarDays, ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import ActionRow from '@/components/ActionRow';
import DebugDetails from '@/components/DebugDetails';
import HelpTip from '@/components/HelpTip';
import SegmentedControl from '@/components/SegmentedControl';
import SensitiveValue from '@/components/SensitiveValue';
import { useAuth } from '@/hooks/useAuth';
import { useKeptHeight } from '@/hooks/useKeptHeight';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useSteadyBusy } from '@/hooks/useSteadyBusy';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppDispatch, useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents, formatCentsShort } from '@/utils/moneyUtils';
import { useFreeDraw } from '@apps/runway/hooks/useFreeDraw';
import { MaskedText } from '@apps/runway/components/MaskedText';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  HOME_WORDS,
  MONEY_CARD_WORDS,
  PRIORITY_LABELS,
} from '@apps/runway/constants';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import StartingAmountsSheet from '@apps/runway/forms/StartingAmountsSheet';
import {
  selectAllMoneyCents,
  selectBalances,
} from '@apps/runway/store/selectors/billCoverSelectors';
import { retryLastPay } from '@apps/runway/store/runwaySlice';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectEffectiveSplit,
  selectEnvelopes,
  selectLastPay,
  selectLastPayRead,
  selectNeedsLastPay,
  selectIsLedgerReady,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import { selectComingDraft } from '@apps/runway/store/selectors/lookaheadSelectors';

import type { DateOnly } from '@apps/runway/types';
import {
  getNextPayOn,
  getPaySplit,
  getWeekSpend,
  pickThisPay,
} from '@apps/runway/utils/homeCards';
import { useIsAllCovered } from '@apps/runway/hooks/useIsAllCovered';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import { selectDrawnBankBacking } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  describeFreeToSpend,
  getMoneySentence,
} from '@apps/runway/utils/balanceText';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const OTHER_KEY = 'runway-home-figure-all';

interface MoneyCardProps {
  today: DateOnly;
  /** What a range in the plan's pay or bills means for the figure, when one drives it. */
  rangeNote: string | null;
  /** The walk ahead, once ready: what decides whether the line may say all is covered. */
  lookahead: Lookahead | null;
  /** Drawn beside the figure switch, clear of the figure's own tap area. */
  action?: ReactNode;
}

function MoneyCard({ today, rangeNote, lookahead, action }: MoneyCardProps) {
  const { isAllCovered, isBeforeFirstPay } = useIsAllCovered(today, lookahead);
  const freeDraw = useFreeDraw(today);
  const isBankBacked = useAppSelector(selectDrawnBankBacking).isBacked;
  const balances = useAppSelector(selectBalances);
  const isPlan = useAppSelector((state) => selectLevel(state) === 'plan');
  const [isOther, setIsOther] = useLocalStoragePreference(OTHER_KEY, false);
  const [isAddingBalance, setIsAddingBalance] = useState(false);
  const { isHidden } = useValuesHidden();
  const { openView, openMoreEntry } = useRunwayUrlState();
  const figure = getFreeToSpendFigure(balances);
  const nextPayOn = useAppSelector(
    (state) =>
      selectListedDays(state, today).open.find(
        (day) => day.on > today && day.status !== 'notArrived',
      )?.on ?? null,
  );
  const nextDate = nextPayOn === null ? null : formatDateOrdinalUTC(nextPayOn);

  const getFree = () => {
    const { value } = describeFreeToSpend(figure);
    return (
      <>
        <Figure
          mark={<PriorityMark kind='free' />}
          label={MONEY_CARD_WORDS.free}
          value={value}
          isSet={figure.kind !== 'unknown'}
          onOpen={() => openView('freeToSpend')}
        />
        <p className='text-muted-foreground text-sm text-pretty'>
          <SensitiveText
            text={getMoneySentence(
              figure,
              nextDate,
              isHidden,
              isAllCovered,
              isBeforeFirstPay,
              isBankBacked,
              freeDraw.total,
            )}
          />
          {rangeNote !== null && !isHidden && (
            <span className='ml-1 inline-block align-middle'>
              <HelpTip title={MONEY_CARD_WORDS.free}>{rangeNote}</HelpTip>
            </span>
          )}
        </p>
        {figure.kind === 'unknown' && (
          <Button
            type='button'
            variant='secondary'
            className='mt-2'
            onClick={() => setIsAddingBalance(true)}
          >
            {MONEY_CARD_WORDS.addBalance}
          </Button>
        )}
      </>
    );
  };

  return (
    <div
      data-money-card
      tabIndex={-1}
      className='bg-card border-border space-y-3 rounded-2xl border p-3'
    >
      <div className='flex items-center gap-2'>
        {/* Narrow phones give up the segments' side padding so the action fits without cutting a word. */}
        <div className='min-w-0 flex-1 max-[389px]:[&_button]:px-0'>
          <SegmentedControl
            label={MONEY_CARD_WORDS.figure}
            options={[
              { value: 'free', label: MONEY_CARD_WORDS.free },
              {
                value: 'other',
                label: isPlan ? MONEY_CARD_WORDS.thisPay : MONEY_CARD_WORDS.all,
              },
            ]}
            value={isOther ? 'other' : 'free'}
            onChange={(next) => setIsOther(next === 'other')}
          />
        </div>
        {action}
      </div>
      <div className='px-1'>
        {!isOther ? (
          getFree()
        ) : isPlan ? (
          <ThisPay today={today} />
        ) : (
          <AllMoney
            isBankBacked={isBankBacked}
            onOpen={() =>
              isBankBacked ? openMoreEntry('accounts') : openView('freeToSpend')
            }
          />
        )}
      </div>
      {isAddingBalance && (
        <StartingAmountsSheet
          isOpen
          onClose={() => setIsAddingBalance(false)}
        />
      )}
    </div>
  );
}

function SensitiveText({ text }: { text: string }) {
  return text.includes('$') ? <SensitiveValue>{text}</SensitiveValue> : text;
}

function Figure({
  mark,
  label,
  value,
  isSet = true,
  onOpen,
}: {
  mark?: ReactNode;
  label: string;
  value: string;
  isSet?: boolean;
  onOpen: () => void;
}) {
  const { isHidden } = useValuesHidden();
  return (
    <Button
      type='button'
      variant='tertiary'
      size='stripped'
      className='text-foreground! h-auto w-full flex-col items-start gap-1 text-left font-normal'
      aria-label={
        isHidden && isSet
          ? `${label}, amount hidden. See it in detail`
          : `${label}, ${value}. See it in detail`
      }
      onClick={onOpen}
    >
      <span className='text-muted-foreground flex items-center gap-1.5 text-sm font-medium'>
        {mark}
        {label}
      </span>
      <span className='flex w-full items-center justify-between gap-3'>
        <span
          className={join(
            'min-w-0 leading-tight font-semibold tracking-tight break-words tabular-nums',
            value.length > 11 ? 'text-3xl max-[359px]:text-2xl' : 'text-4xl',
          )}
        >
          {isSet ? <SensitiveValue>{value}</SensitiveValue> : value}
        </span>
        <ChevronRight
          className='text-muted-foreground size-5 shrink-0'
          aria-hidden='true'
        />
      </span>
    </Button>
  );
}

function AllMoney({
  isBankBacked,
  onOpen,
}: {
  isBankBacked: boolean;
  onOpen: () => void;
}) {
  const balances = useAppSelector(selectBalances);
  const allCents = useAppSelector(selectAllMoneyCents);
  const missing = useAppSelector((state) =>
    selectAccounts(state)
      .filter((account) => account.balanceCents === null)
      .map((account) => account.name)
      .join('\n'),
  );
  const { isHidden } = useValuesHidden();
  const isKnown = balances.isStarted && balances.hasMoney;
  return (
    <>
      <Figure
        label={MONEY_CARD_WORDS.all}
        value={isKnown ? formatCents(allCents) : HOME_WORDS.notSet}
        isSet={isKnown}
        onOpen={onOpen}
      />
      {isKnown && (balances.freeToSpendCents >= 0 || isHidden) && (
        <p className='text-muted-foreground text-sm'>
          <SensitiveText
            text={MONEY_CARD_WORDS.ofFree(
              formatCents(Math.max(0, balances.freeToSpendCents)),
            )}
          />
          {!isBankBacked && (
            <span className='ml-1 inline-block align-middle'>
              <HelpTip title={MONEY_CARD_WORDS.all}>
                {MONEY_CARD_WORDS.allHelp}
              </HelpTip>
            </span>
          )}
        </p>
      )}
      {isBankBacked && missing !== '' && (
        <p className='text-muted-foreground text-sm wrap-anywhere'>
          {MONEY_CARD_WORDS.missing(missing.split('\n'))}
        </p>
      )}
    </>
  );
}

function ThisPay({ today }: { today: DateOnly }) {
  const { openDay, showTab } = useRunwayUrlState();
  const dispatch = useAppDispatch();
  const uid = useAuth().user?.uid ?? null;
  const isRetrying = useSteadyBusy(
    useAppSelector((state) => state.runway.isRetryingLastPay),
  );
  const { isHidden } = useValuesHidden();
  const listed = useAppSelector((state) => selectListedDays(state, today));
  const isLoaded = useAppSelector(selectIsLedgerReady);
  const needsEarlier = useAppSelector(selectNeedsLastPay);
  const read = useAppSelector(selectLastPayRead);
  const last = useAppSelector((state) => selectLastPay(state, today).pay);
  const lastSplit = useAppSelector(
    (state) => selectLastPay(state, today).split,
  );
  const picked = pickThisPay({
    today,
    isLoaded,
    confirmed: listed.confirmed,
    open: listed.open,
    needsEarlier,
    earlier:
      read === null
        ? null
        : {
            pay: last,
            hasFailed: read.error !== null,
            isCapped: read.isCapped,
          },
  });
  const pay = picked.kind === 'pay' ? picked.pay : null;
  const isEarlier = pay !== null && pay.dayKey === last?.dayKey;
  const windowRecord = useAppSelector((state) =>
    pay ? selectEffectiveSplit(state, pay.dayKey) : null,
  );
  const record = isEarlier ? lastSplit : windowRecord;
  const view = useAppSelector((state) =>
    pay && pay.status !== 'confirmed'
      ? selectComingDraft(state, pay.dayKey, today)
      : null,
  );
  const lines = record?.lines ?? view?.draft.lines ?? null;
  const freeCents =
    record?.freeToSpendCents ?? view?.draft.freeToSpend.cents ?? 0;
  const envelopes = useAppSelector((state) => selectEnvelopes(state, today));

  const isSettled =
    picked.kind === 'none' ||
    picked.kind === 'unfound' ||
    (picked.kind === 'pay' && lines !== null);
  const { ref, minHeight } = useKeptHeight(
    uid === null ? null : `runway.thisPayHeight.${uid}`,
    isSettled,
  );

  const getContent = () => {
    if (picked.kind === 'none') {
      return (
        <p className='text-muted-foreground text-sm'>
          {picked.next
            ? MONEY_CARD_WORDS.firstPay(formatDateOrdinalUTC(picked.next.on))
            : MONEY_CARD_WORDS.noPay}
        </p>
      );
    }
    if (picked.kind === 'unfound') {
      return (
        <ActionRow
          hasChevron
          icon={<CalendarDays />}
          label={MONEY_CARD_WORDS.unfoundPay}
          onClick={() => showTab('days')}
        />
      );
    }
    if (picked.kind === 'failed') {
      return (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-sm'>
            {read?.isOffline
              ? MONEY_CARD_WORDS.offlinePay
              : MONEY_CARD_WORDS.failedPay}
          </p>
          {!read?.isOffline && (
            <Button
              type='button'
              variant='secondary'
              loading={isRetrying}
              onClick={() => dispatch(retryLastPay())}
            >
              {MONEY_CARD_WORDS.tryAgain}
            </Button>
          )}
          <DebugDetails message={read?.error ?? ''} />
        </div>
      );
    }
    if (!pay || lines === null) {
      return (
        <p className='text-muted-foreground text-sm'>
          {MONEY_CARD_WORDS.loadingPay}
        </p>
      );
    }
    const wantIds = new Set(
      envelopes
        .filter(({ version }) => version.payload.priority === 'want')
        .map(({ item }) => item.id),
    );
    const weekCents = getWeekSpend({
      payOn: pay.on,
      nextOn: getNextPayOn(listed.open, pay.on),
      freeCents,
      wantCents: lines
        .filter((line) => !line.repaysFree && wantIds.has(line.itemId))
        .reduce((sum, line) => sum + line.cents, 0),
    });
    const split = getPaySplit(lines, freeCents);
    // Hidden amounts must not give away that the pay runs short.
    const isShort = split.shortCents > 0 && !isHidden;
    const parts = split.parts.map(({ part, cents }) => ({
      part,
      cents,
      label:
        part === 'free' ? MONEY_CARD_WORDS.leftFromPay : PRIORITY_LABELS[part],
    }));
    const date = formatDateOrdinalUTC(pay.on);

    return (
      <div className='space-y-2'>
        <Figure
          label={MONEY_CARD_WORDS.thisPay}
          value={formatCents(split.totalCents)}
          onOpen={() => openDay(pay.dayKey)}
        />
        <p className='text-muted-foreground text-sm'>
          {MONEY_CARD_WORDS.thisPayLine(date)}
        </p>
        {weekCents !== null && (
          <p className='text-sm font-medium'>
            <MaskedText>
              {MONEY_CARD_WORDS.weekSpend(formatCentsShort(weekCents))}
            </MaskedText>
          </p>
        )}
        <div
          className='bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full'
          aria-hidden='true'
        >
          {!isHidden &&
            split.drawnCents > 0 &&
            parts.map(({ part, cents }) =>
              cents > 0 ? (
                <span
                  key={part}
                  style={{
                    width: `${(cents / split.drawnCents) * 100}%`,
                    background: `var(--runway-${part}-ink)`,
                  }}
                />
              ) : null,
            )}
        </div>
        <ul className='flex flex-wrap gap-x-3 gap-y-1 text-sm'>
          {parts
            .filter(({ part }) => part !== 'free' || !isShort)
            .map(({ part, cents, label }) => (
              <li key={part} className='flex items-center gap-1.5'>
                <span
                  className='size-2 rounded-full'
                  style={{ background: `var(--runway-${part}-ink)` }}
                  aria-hidden='true'
                />
                {label}
                <SensitiveValue className='font-medium tabular-nums'>
                  {formatCents(cents)}
                </SensitiveValue>
              </li>
            ))}
          {isShort && (
            <li className='font-medium text-(--runway-warning-ink)'>
              <SensitiveValue>
                {MONEY_CARD_WORDS.short(formatCents(split.shortCents))}
              </SensitiveValue>
            </li>
          )}
        </ul>
      </div>
    );
  };

  return (
    <div ref={ref} style={{ minHeight }}>
      {getContent()}
    </div>
  );
}

export default MoneyCard;
