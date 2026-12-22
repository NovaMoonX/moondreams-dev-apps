import { useState } from 'react';
import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import { keepEntryFor, useReturnedSheet } from '@/hooks/useBackHistory';
import DetailSheet from '@/components/DetailSheet';
import SensitiveValue from '@/components/SensitiveValue';
import ShowMoreButton from '@/components/ShowMoreButton';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useNow } from '@/hooks/useNow';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import { formatCentsShort } from '@/utils/moneyUtils';
import {
  FIX_ROWS_SHOWN,
  FIX_WORDS,
  HOME_CARD_WORDS,
  PROBLEM_WORDS,
} from '@apps/runway/constants';
import {
  getHomeHorizonShort,
  groupProblems,
  type ProblemGroup,
} from '@apps/runway/utils/lookaheadText';
import {
  groupShortsByItem,
  type ShortItem,
} from '@apps/runway/utils/homeCards';
import EmailEventSheet from '@apps/runway/components/EmailEventSheet';
import { describeNoticeWarning } from '@apps/runway/components/emailWords';
import NoticeWarningRow from '@apps/runway/components/NoticeWarningRow';
import type { NoticeWarning } from '@apps/runway/engine/bankNotices';
import { useNoticeWarnings } from '@apps/runway/hooks/useBankNotices';
import { useEmailEvents } from '@apps/runway/hooks/useEmailPurchases';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import NotSharedFixRow from '@apps/runway/components/NotSharedFixRow';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import {
  useNotSharedFixes,
  type NotSharedFix,
} from '@apps/runway/hooks/useNotSharedFixes';
import {
  selectAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import ProblemRow from '@apps/runway/components/ProblemRow';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useOpenIncomeFix } from '@apps/runway/hooks/useOpenIncomeFix';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface FixesSheetProps {
  /** Null before the plan can look ahead (no income yet). */
  lookahead: Lookahead | null;
}

type WarningRow =
  | { kind: 'plan'; group: ProblemGroup }
  | { kind: 'short'; short: ShortItem }
  | { kind: 'notShared'; fix: NotSharedFix }
  | { kind: 'notice'; warning: NoticeWarning };

const getRowKey = (row: WarningRow) => {
  if (row.kind === 'notice') return `notice:${row.warning.eventId}`;
  if (row.kind === 'short') return `short:${row.short.key}`;
  if (row.kind === 'notShared')
    return `notShared:${row.fix.kind}:${row.fix.id}`;
  const { group } = row;
  if (group.kind === 'undated') return 'undated';
  if (group.kind === 'horizon') {
    const { short } = group;
    return `horizon:${short.kind}:${short.itemId}:${short.name}:${short.dueOn}`;
  }
  if (group.kind === 'day') return `day:${group.on}:${group.dayKey}`;
  if (group.kind === 'afterIncome') return 'afterIncome';
  const id =
    group.problem.kind === 'noIncome'
      ? group.problem.billId
      : group.problem.itemId;
  return `single:${group.on}:${group.problem.kind}:${id}`;
};

const RETURN_KEY = 'runway-warnings-account';
/** "Nothing is planned after" the last income day, as a door to the pay that ends (or a new one). */
function IncomeEndRow({ text }: { text: string }) {
  const { open, hasEndingPay } = useOpenIncomeFix();
  const action = hasEndingPay ? FIX_WORDS.openIncomeEnd : FIX_WORDS.addIncome;
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! border-border bg-muted/60 mt-3 h-auto w-full items-start justify-start gap-3 rounded-xl border p-3! text-left font-normal whitespace-normal'
      aria-label={`${text} ${action}`}
      onClick={open}
    >
      <span className='min-w-0 flex-1'>
        <span className='block text-sm break-words'>{text}</span>
        <span className='text-primary block text-sm font-medium'>{action}</span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-0.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

function ShortRow({ short }: { short: ShortItem }) {
  const { openDay } = useRunwayUrlState();
  const amount = formatCentsShort(short.firstShortBy);
  const date = formatDateOrdinalUTC(short.firstOn);
  const isOne = short.count === 1;

  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
      onClick={() => {
        keepEntryFor('fixes');
        openDay(short.firstDayKey);
      }}
    >
      <span
        className='grid size-9 shrink-0 place-items-center rounded-full bg-(--runway-warning-soft) text-(--runway-warning-ink) shadow-[inset_0_0_0_1px_var(--runway-warning-edge)]'
        aria-hidden='true'
      >
        <TriangleAlert className='h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>
          {isOne ? (
            <SensitiveValue>
              {HOME_CARD_WORDS.shortTitle(short.name, amount)}
            </SensitiveValue>
          ) : (
            HOME_CARD_WORDS.shortTimesTitle(short.name, short.count)
          )}
        </span>
        <span className='text-muted-foreground block text-sm break-words'>
          {isOne ? (
            HOME_CARD_WORDS.shortOn(date)
          ) : (
            <SensitiveValue>
              {HOME_CARD_WORDS.shortTimesLine(amount, date)}
            </SensitiveValue>
          )}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

// The open list lives in the URL, so coming back from a row's day lands on it again.
function FixesSheet({ lookahead }: FixesSheetProps) {
  const { isFixesOpen, closeFixes, openFixes } = useRunwayUrlState();
  const { isHidden } = useValuesHidden();
  const today = todayAsUtcDate(useNow(60_000));
  const incomeEndsOn = lookahead?.incomeEndsOn ?? null;
  const [isAllShown, setIsAllShown] = useState(false);
  const [paying, setPaying] = useState<OpenedCard | null>(null);
  const allCards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAccounts);
  const undated = lookahead?.undated ?? [];
  const [openNoticeId, setOpenNoticeId] = useState<string | null>(null);
  const noticeWarnings = useNoticeWarnings();
  const emailEvents = useEmailEvents();
  const openNoticeEvent =
    emailEvents.find((event) => event.id === openNoticeId) ?? null;
  const notSharedFixes = useNotSharedFixes();
  const [openAccount, setOpenAccount] =
    useReturnedSheet<OpenedAccount>(RETURN_KEY);
  const problems = lookahead?.problems ?? [];
  // A bank that stopped sharing leads: every figure for that card or account is stale until it is shared again.
  const rows: WarningRow[] = [
    ...notSharedFixes.map(
      (fix) => ({ kind: 'notShared', fix }) satisfies WarningRow,
    ),
    ...groupShortsByItem(problems).map(
      (short) => ({ kind: 'short', short }) satisfies WarningRow,
    ),
    ...groupProblems(
      problems.filter((problem) => problem.kind !== 'short'),
    ).map((group) => ({ kind: 'plan', group }) satisfies WarningRow),
    ...getHomeHorizonShort(lookahead, today).map(
      (short) =>
        ({
          kind: 'plan',
          group: { kind: 'horizon', on: short.dueOn, short },
        }) satisfies WarningRow,
    ),
    ...noticeWarnings.map(
      (warning) => ({ kind: 'notice', warning }) satisfies WarningRow,
    ),
    ...(undated.length === 0
      ? []
      : [
          {
            kind: 'plan',
            group: { kind: 'undated', bills: undated },
          } satisfies WarningRow,
        ]),
  ];
  const openNotShared = (fix: NotSharedFix) => {
    closeFixes();
    if (fix.kind === 'card') setPaying({ cardId: fix.id, view: 'menu' });
    else setOpenAccount({ accountId: fix.id, view: 'menu' });
  };
  const endsText =
    incomeEndsOn === null
      ? null
      : FIX_WORDS.incomeEnds(formatDateOrdinalUTC(incomeEndsOn));
  const shown = isAllShown ? rows : rows.slice(0, FIX_ROWS_SHOWN);

  return (
    <>
      <DetailSheet
        isOpen={isFixesOpen}
        onClose={closeFixes}
        title={PROBLEM_WORDS.title}
        actions={<ValuesEyeButton />}
      >
        {isFixesOpen && isHidden && <NeedsALookRow />}
        {isFixesOpen && !isHidden && rows.length > 0 && (
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            {shown.map((row) => (
              <li
                key={getRowKey(row)}
                className='first:[&>button]:rounded-t-2xl last:[&>button]:rounded-b-2xl'
              >
                {row.kind === 'short' ? (
                  <ShortRow short={row.short} />
                ) : row.kind === 'notShared' ? (
                  <NotSharedFixRow
                    fix={row.fix}
                    onOpen={() => openNotShared(row.fix)}
                  />
                ) : row.kind === 'notice' ? (
                  <NoticeWarningRow
                    warning={row.warning}
                    sentence={describeNoticeWarning(row.warning)}
                    onOpenEmail={(eventId) => {
                      closeFixes();
                      setOpenNoticeId(eventId);
                    }}
                  />
                ) : (
                  <ProblemRow group={row.group} />
                )}
              </li>
            ))}
            {rows.length > FIX_ROWS_SHOWN && (
              <li className='px-3 py-1'>
                <ShowMoreButton
                  isOpen={isAllShown}
                  onClick={() => setIsAllShown((current) => !current)}
                >
                  {isAllShown ? 'Show fewer' : `Show all ${rows.length}`}
                </ShowMoreButton>
              </li>
            )}
          </ul>
        )}
        {isFixesOpen && !isHidden && endsText !== null && (
          <IncomeEndRow text={endsText} />
        )}
      </DetailSheet>
      <CardSheets cards={allCards} open={paying} onChange={setPaying} />
      <AccountSheets
        accounts={accounts}
        open={openAccount}
        onChange={setOpenAccount}
        returnKey={RETURN_KEY}
      />
      {openNoticeEvent !== null && (
        <EmailEventSheet
          event={openNoticeEvent}
          onClose={() => {
            setOpenNoticeId(null);
            openFixes();
          }}
        />
      )}
    </>
  );
}

export default FixesSheet;
