import { useState, type ReactNode } from 'react';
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
  type ProblemGroup,
} from '@apps/runway/utils/lookaheadText';
import {
  splitFixes,
  type BillShort,
  type ShortItem,
} from '@apps/runway/utils/homeCards';
import CoverFromSheet from '@apps/runway/components/CoverFromSheet';
import { SeenItemSheet } from '@apps/runway/components/DraftLine';
import { useBillShorts } from '@apps/runway/hooks/useBillShorts';
import { useDueBillEntries } from '@apps/runway/hooks/useDueBillEntries';
import { useCoverPlaces } from '@apps/runway/hooks/useCoverMoves';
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
  selectBillPayments,
  selectHorizonItems,
  selectStance,
} from '@apps/runway/store/selectors/runwaySelectors';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import ProblemRow from '@apps/runway/components/ProblemRow';
import HorizonSheet from '@apps/runway/screens/plan/HorizonSheet';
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
  | { kind: 'billShort'; short: BillShort }
  | { kind: 'notShared'; fix: NotSharedFix }
  | { kind: 'notice'; warning: NoticeWarning };

const getRowKey = (row: WarningRow) => {
  if (row.kind === 'notice') return `notice:${row.warning.eventId}`;
  if (row.kind === 'billShort') return `billShort:${row.short.itemId}`;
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

interface ShortRowProps {
  title: ReactNode;
  line: ReactNode;
  onOpen: () => void;
}

function ShortRow({ title, line, onOpen }: ShortRowProps) {
  return (
    <Button
      type='button'
      variant='tertiary'
      className='text-foreground! h-auto min-h-14 w-full items-start justify-start gap-3 rounded-none p-3! text-left font-normal whitespace-normal'
      onClick={onOpen}
    >
      <span
        className='grid size-9 shrink-0 place-items-center rounded-full bg-(--runway-warning-soft) text-(--runway-warning-ink) shadow-[inset_0_0_0_1px_var(--runway-warning-edge)]'
        aria-hidden='true'
      >
        <TriangleAlert className='h-4 w-4' />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block font-medium break-words'>{title}</span>
        <span className='text-muted-foreground block text-sm break-words'>
          {line}
        </span>
      </span>
      <ChevronRight
        className='text-muted-foreground mt-2.5 h-4 w-4 shrink-0'
        aria-hidden='true'
      />
    </Button>
  );
}

function PayShortRow({ short }: { short: ShortItem }) {
  const { openDay } = useRunwayUrlState();
  const today = todayAsUtcDate();
  const horizons = useAppSelector((state) => selectHorizonItems(state, today));
  const stance = useAppSelector(selectStance);
  const [isCovering, setIsCovering] = useState(false);
  const found = short.isCost
    ? (horizons.find(({ item }) => item.id === short.itemId) ?? null)
    : null;
  const amount = formatCentsShort(short.firstShortBy);
  const date = formatDateOrdinalUTC(short.firstOn);
  const isOne = short.count === 1;

  const row = (
    <ShortRow
      title={
        isOne ? (
          <SensitiveValue>
            {HOME_CARD_WORDS.shortTitle(short.name, amount)}
          </SensitiveValue>
        ) : (
          HOME_CARD_WORDS.shortTimesTitle(short.name, short.count)
        )
      }
      line={
        isOne ? (
          HOME_CARD_WORDS.shortOn(date)
        ) : (
          <SensitiveValue>
            {HOME_CARD_WORDS.shortTimesLine(amount, date)}
          </SensitiveValue>
        )
      }
      onOpen={() => {
        if (found) return setIsCovering(true);
        keepEntryFor('fixes');
        openDay(short.firstDayKey);
      }}
    />
  );

  return (
    <>
      {row}
      {isCovering && found && (
        <HorizonSheet
          itemId={short.itemId}
          horizon={found.version.payload}
          today={today}
          stance={stance}
          coverCents={short.firstShortBy}
          onClose={() => setIsCovering(false)}
        />
      )}
    </>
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
  const [openShort, setOpenShort] = useState<
    (BillShort & { isCover: boolean }) | null
  >(null);
  const shortPayment = useAppSelector((state) =>
    openShort === null
      ? null
      : (selectBillPayments(state, today)[openShort.itemId]?.find(
          (payment) => payment.dueOn === openShort.dueOn,
        ) ?? null),
  );
  const hasSpare = useCoverPlaces(today, []).length > 0;
  const dueBills = useDueBillEntries(lookahead, today);
  const allBillShorts = useBillShorts(today, lookahead, dueBills);
  const { shorts, billShorts, groups } = splitFixes({
    problems: lookahead?.problems ?? [],
    billShorts: allBillShorts,
    dueBills,
  });
  // A bank that stopped sharing leads: every figure for that card or account is stale until it is shared again.
  const rows: WarningRow[] = [
    ...notSharedFixes.map(
      (fix) => ({ kind: 'notShared', fix }) satisfies WarningRow,
    ),
    ...shorts.map((short) => ({ kind: 'short', short }) satisfies WarningRow),
    ...billShorts.map(
      (short) => ({ kind: 'billShort', short }) satisfies WarningRow,
    ),
    ...groups.map((group) => ({ kind: 'plan', group }) satisfies WarningRow),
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
  const leaveShort = () => {
    setOpenShort(null);
    if (rows.length > 1) openFixes();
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
          <ul className='border-border divide-border divide-y rounded-2xl border bg-(--color-card)'>
            {shown.map((row) => (
              <li
                key={getRowKey(row)}
                className='first:[&>button]:rounded-t-2xl last:[&>button]:rounded-b-2xl'
              >
                {row.kind === 'short' ? (
                  <PayShortRow short={row.short} />
                ) : row.kind === 'billShort' ? (
                  <ShortRow
                    title={
                      <SensitiveValue>
                        {HOME_CARD_WORDS.shortTitle(
                          row.short.name,
                          formatCentsShort(row.short.shortCents),
                        )}
                      </SensitiveValue>
                    }
                    line={HOME_CARD_WORDS.dueOn(
                      formatDateOrdinalUTC(row.short.dueOn),
                    )}
                    onOpen={() => {
                      closeFixes();
                      setOpenShort({
                        ...row.short,
                        isCover: hasSpare && row.short.coverCents > 0,
                      });
                    }}
                  />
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
      {openShort !== null &&
        (openShort.isCover ? (
          <CoverFromSheet
            target={{
              id: openShort.itemId,
              name: openShort.name,
              cents: openShort.coverCents,
            }}
            onClose={leaveShort}
            onLeave={() => setOpenShort(null)}
          />
        ) : (
          <SeenItemSheet
            itemId={openShort.itemId}
            kind='bill'
            today={today}
            payment={shortPayment}
            onBack={leaveShort}
            onClose={leaveShort}
          />
        ))}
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
