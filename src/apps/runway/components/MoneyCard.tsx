import { useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import HelpTip from '@/components/HelpTip';
import SegmentedControl from '@/components/SegmentedControl';
import SensitiveValue from '@/components/SensitiveValue';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCents } from '@/utils/moneyUtils';
import PriorityMark from '@apps/runway/components/PriorityMark';
import {
  HOME_WORDS,
  MONEY_CARD_WORDS,
  PRIORITY_LABELS,
} from '@apps/runway/constants';
import { getFreeToSpendFigure } from '@apps/runway/engine/balances';
import StartingAmountsSheet from '@apps/runway/forms/StartingAmountsSheet';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import { selectLevel } from '@apps/runway/store/selectors/levelSelectors';
import {
  selectAccounts,
  selectDraft,
  selectEffectiveSplit,
  selectListedDays,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { DateOnly, Priority } from '@apps/runway/types';
import { describeFreeToSpend } from '@apps/runway/utils/balanceText';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

const OTHER_KEY = 'runway-home-figure-all';
const PARTS = ['must', 'should', 'want', 'free'] as const;

interface MoneyCardProps {
  today: DateOnly;
  /** What a range in the plan's pay or bills means for the figure, when one drives it. */
  rangeNote: string | null;
}

/** Home's money: Free to Spend, or the other figure for this level (this pay on Plan, all money from Track). */
function MoneyCard({ today, rangeNote }: MoneyCardProps) {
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

  const getSentence = () => {
    if (figure.kind === 'unknown') return MONEY_CARD_WORDS.unknown;
    if (figure.kind === 'over') {
      return MONEY_CARD_WORDS.over(formatCents(figure.cents), nextDate);
    }
    if (figure.cents === 0) return MONEY_CARD_WORDS.zero(nextDate);
    return nextDate === null
      ? MONEY_CARD_WORDS.noNextPay
      : MONEY_CARD_WORDS.until(nextDate);
  };

  const getFree = () => {
    const { value } = describeFreeToSpend(figure);
    return (
      <>
        <Figure
          mark={<PriorityMark kind='free' />}
          label={MONEY_CARD_WORDS.free}
          value={value}
          onOpen={() => openView('freeToSpend')}
        />
        <p className='text-muted-foreground text-sm text-pretty'>
          {isHidden && figure.kind === 'over' ? (
            MONEY_CARD_WORDS.zero(nextDate)
          ) : (
            <SensitiveText text={getSentence()} />
          )}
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
      <div className='px-1'>
        {!isOther ? (
          getFree()
        ) : isPlan ? (
          <ThisPay today={today} />
        ) : (
          <AllMoney onOpen={() => openMoreEntry('accounts')} />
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
  onOpen,
}: {
  mark?: ReactNode;
  label: string;
  value: string;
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
        isHidden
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
        <span className='min-w-0 text-4xl leading-tight font-semibold tracking-tight break-words tabular-nums'>
          <SensitiveValue>{value}</SensitiveValue>
        </span>
        <ChevronRight
          className='text-muted-foreground size-5 shrink-0'
          aria-hidden='true'
        />
      </span>
    </Button>
  );
}

function AllMoney({ onOpen }: { onOpen: () => void }) {
  const balances = useAppSelector(selectBalances);
  const missing = useAppSelector((state) =>
    selectAccounts(state)
      .filter((account) => account.balanceCents === null)
      .map((account) => account.name)
      .join('\n'),
  );
  const isKnown = balances.isStarted && balances.hasMoney;
  return (
    <>
      <Figure
        label={MONEY_CARD_WORDS.all}
        value={
          isKnown ? formatCents(balances.moneyOnHandCents) : HOME_WORDS.notSet
        }
        onOpen={onOpen}
      />
      {isKnown && (
        <p className='text-muted-foreground text-sm'>
          <SensitiveText
            text={MONEY_CARD_WORDS.ofFree(
              formatCents(Math.max(0, balances.freeToSpendCents)),
            )}
          />
        </p>
      )}
      {missing !== '' && (
        <p className='text-muted-foreground text-sm wrap-anywhere'>
          {MONEY_CARD_WORDS.missing(missing.split('\n'))}
        </p>
      )}
    </>
  );
}

/** The latest pay that has landed, split by priority; before the first one, when it comes. */
function ThisPay({ today }: { today: DateOnly }) {
  const { openDay } = useRunwayUrlState();
  const { isHidden } = useValuesHidden();
  const listed = useAppSelector((state) => selectListedDays(state, today));
  const confirmed = listed.confirmed.find((day) => day.on <= today);
  const landed =
    listed.open
      .filter((day) => day.on <= today && day.status !== 'notArrived')
      .at(-1) ?? null;
  const pay =
    confirmed && (!landed || confirmed.on >= landed.on) ? confirmed : landed;
  const record = useAppSelector((state) =>
    pay ? selectEffectiveSplit(state, pay.dayKey) : null,
  );
  const view = useAppSelector((state) =>
    pay && pay.status !== 'confirmed'
      ? selectDraft(state, pay.dayKey, today)
      : null,
  );
  const lines = record?.lines ?? view?.draft.lines ?? null;
  const freeCents =
    record?.freeToSpendCents ?? view?.draft.freeToSpend.cents ?? 0;

  if (!pay || lines === null) {
    const next = listed.open.find((day) => day.on > today);
    return (
      <p className='text-muted-foreground text-sm'>
        {next
          ? MONEY_CARD_WORDS.firstPay(formatDateOrdinalUTC(next.on))
          : MONEY_CARD_WORDS.noPay}
      </p>
    );
  }

  const toCents = (part: Priority | 'free') =>
    part === 'free'
      ? Math.max(0, freeCents)
      : lines
          .filter((line) => line.tier === part)
          .reduce((sum, line) => sum + line.cents, 0);
  const parts = PARTS.map((part) => ({
    part,
    cents: toCents(part),
    label: part === 'free' ? MONEY_CARD_WORDS.free : PRIORITY_LABELS[part],
  }));
  const total = parts.reduce((sum, entry) => sum + entry.cents, 0);
  const date = formatDateOrdinalUTC(pay.on);

  return (
    <div className='space-y-2'>
      <Figure
        label={MONEY_CARD_WORDS.thisPay}
        value={formatCents(total)}
        onOpen={() => openDay(pay.dayKey)}
      />
      <p className='text-muted-foreground text-sm'>
        {MONEY_CARD_WORDS.thisPayLine(date)}
      </p>
      <div
        className='bg-muted flex h-3 gap-0.5 overflow-hidden rounded-full'
        aria-hidden='true'
      >
        {!isHidden &&
          total > 0 &&
          parts.map(({ part, cents }) =>
            cents > 0 ? (
              <span
                key={part}
                style={{
                  width: `${(cents / total) * 100}%`,
                  background: `var(--runway-${part}-ink)`,
                }}
              />
            ) : null,
          )}
      </div>
      <ul className='flex flex-wrap gap-x-3 gap-y-1 text-sm'>
        {parts.map(({ part, cents, label }) => (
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
      </ul>
    </div>
  );
}

export default MoneyCard;
