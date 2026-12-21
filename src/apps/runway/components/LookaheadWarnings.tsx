import { useState, useLayoutEffect } from 'react';
import { ChevronRight, TriangleAlert } from 'lucide-react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import { clearReturn, readReturn } from '@/hooks/useBackHistory';
import DetailSheet from '@/components/DetailSheet';
import ShowMoreButton from '@/components/ShowMoreButton';
import SensitiveValue from '@/components/SensitiveValue';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatDateOrdinalUTC } from '@/utils/formatUtils';
import {
  ACCOUNT_MOVE_WORDS,
  CARD_WORDS,
  FIX_ROWS_SHOWN,
  FIX_WORDS,
  LINK_WORDS,
  PROBLEM_WORDS,
} from '@apps/runway/constants';
import {
  describeGroupShort,
  getHomeHorizonShort,
  groupProblems,
  type ProblemGroup,
} from '@apps/runway/utils/lookaheadText';
import {
  describeDueCard,
  describeDueNote,
  getCardName,
} from '@apps/runway/utils/cardText';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import type { PayTransfer } from '@apps/runway/engine/payTransfers';
import { EmailWarningRow } from '@apps/runway/components/EmailOverdueRow';
import EmailEventSheet from '@apps/runway/components/EmailEventSheet';
import {
  EMAIL_WORDS,
  describeNoticeWarning,
} from '@apps/runway/components/emailWords';
import NoticeWarningRow from '@apps/runway/components/NoticeWarningRow';
import type { NoticeWarning } from '@apps/runway/engine/bankNotices';
import { useNoticeWarnings } from '@apps/runway/hooks/useBankNotices';
import {
  useEmailEvents,
  useEmailOverduePurchases,
} from '@apps/runway/hooks/useEmailPurchases';
import EmailOverdueScreen from '@apps/runway/screens/home/EmailOverdueScreen';
import { getMinimumDue, type DueCard } from '@apps/runway/engine/cards';
import type { Lookahead } from '@apps/runway/engine/lookahead';
import CardSheets, {
  type OpenedCard,
} from '@apps/runway/components/CardSheets';
import DueCardRow from '@apps/runway/components/DueCardRow';
import NotSharedFixRow from '@apps/runway/components/NotSharedFixRow';
import AccountSheets, {
  type OpenedAccount,
} from '@apps/runway/components/AccountSheets';
import {
  useNotSharedFixes,
  type NotSharedFix,
} from '@apps/runway/hooks/useNotSharedFixes';
import MoveWarningRow from '@apps/runway/components/MoveWarningRow';
import {
  selectAccounts,
  selectAllCards,
} from '@apps/runway/store/selectors/runwaySelectors';
import type { HomeMoves } from '@apps/runway/store/selectors/moveSelectors';
import {
  describeHopHomeNote,
  describeHopShort,
  describeHopSummary,
  toHopView,
} from '@apps/runway/utils/moveText';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import ProblemRow from '@apps/runway/components/ProblemRow';
import { useOpenIncomeFix } from '@apps/runway/hooks/useOpenIncomeFix';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';
import { getLinkedStatement } from '@apps/runway/engine/moveTick';

interface LookaheadWarningsProps {
  /** Null before the plan can look ahead (no income yet); cards coming due still warn. */
  lookahead: Lookahead | null;
  /** Cards coming due with money waiting; each is its own row beside the plan's problems. */
  dueCards?: readonly DueCard[];
  /** The latest confirmed day's moves still to do. */
  moves?: HomeMoves | null;
}

type WarningRow =
  | { kind: 'plan'; group: ProblemGroup }
  | { kind: 'card'; due: DueCard }
  | { kind: 'move'; dayKey: string; move: PayTransfer }
  | { kind: 'email'; count: number }
  | { kind: 'notShared'; fix: NotSharedFix }
  | { kind: 'notice'; warning: NoticeWarning };

const getRowKey = (row: WarningRow) => {
  if (row.kind === 'email') return 'email';
  if (row.kind === 'notice') return `notice:${row.warning.eventId}`;
  if (row.kind === 'notShared')
    return `notShared:${row.fix.kind}:${row.fix.id}`;
  if (row.kind === 'card') return `card:${row.due.card.id}`;
  if (row.kind === 'move') return `move:${row.dayKey}:${row.move.lineId}`;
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

/** What stops the plan, as one warning row that counts the rest; it opens "Things to fix", one row per problem, soonest first. The open list lives in the URL, so coming back from a row's day lands on it again. */
function LookaheadWarnings({
  lookahead,
  dueCards = [],
  moves = null,
}: LookaheadWarningsProps) {
  const { isFixesOpen, openFixes, closeFixes } = useRunwayUrlState();
  const { isHidden } = useValuesHidden();
  const incomeEndsOn = lookahead?.incomeEndsOn ?? null;
  const [isAllShown, setIsAllShown] = useState(false);
  const [paying, setPaying] = useState<OpenedCard | null>(null);
  const allCards = useAppSelector(selectAllCards);
  const accounts = useAppSelector(selectAccounts);
  const undated = lookahead?.undated ?? [];
  const today = todayAsUtcDate(useNow(60_000));
  const emailOverdue = useEmailOverduePurchases();
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [openNoticeId, setOpenNoticeId] = useState<string | null>(null);
  const noticeWarnings = useNoticeWarnings();
  const emailEvents = useEmailEvents();
  const openNoticeEvent =
    emailEvents.find((event) => event.id === openNoticeId) ?? null;
  const notSharedFixes = useNotSharedFixes();
  const [openAccount, setOpenAccount] = useState<OpenedAccount | null>(() =>
    readReturn<OpenedAccount>(RETURN_KEY),
  );
  useLayoutEffect(() => clearReturn(RETURN_KEY), []);
  // A bank that stopped sharing leads: every figure for that card or account is stale until it is shared again.
  const rows: WarningRow[] = [
    ...notSharedFixes.map(
      (fix) => ({ kind: 'notShared', fix }) satisfies WarningRow,
    ),
    ...[
      ...groupProblems(lookahead?.problems ?? []).map((group) => ({
        on: group.on,
        row: { kind: 'plan', group } satisfies WarningRow,
      })),
      ...getHomeHorizonShort(lookahead, today).map((short) => ({
        on: short.dueOn,
        row: {
          kind: 'plan',
          group: { kind: 'horizon', on: short.dueOn, short },
        } satisfies WarningRow,
      })),
      ...dueCards.map((due) => ({
        on: due.dueOn,
        row: { kind: 'card', due } satisfies WarningRow,
      })),
      ...noticeWarnings.map((warning) => ({
        on: Math.min(warning.kind === 'matched' ? warning.dueOn : today, today),
        row: { kind: 'notice', warning } satisfies WarningRow,
      })),
      ...(moves?.moves ?? []).map((move) => ({
        on: move.byOn ?? Number.MAX_SAFE_INTEGER,
        row: {
          kind: 'move',
          dayKey: moves?.dayKey ?? '',
          move,
        } satisfies WarningRow,
      })),
    ]
      .sort((a, b) => a.on - b.on)
      .map(({ row }) => row),
    ...(undated.length === 0
      ? []
      : [
          {
            kind: 'plan',
            group: { kind: 'undated', bills: undated },
          } satisfies WarningRow,
        ]),
    ...(emailOverdue.length === 0
      ? []
      : [{ kind: 'email', count: emailOverdue.length } satisfies WarningRow]),
  ];
  const first = rows[0] ?? null;
  // A card coming due is not a gap in the plan, so a list of only cards is not "things to fix".
  const isCardsOnly =
    rows.length > 0 && rows.every((row) => row.kind === 'card');
  const isMovesOnly =
    rows.length > 0 && rows.every((row) => row.kind === 'move');
  const words = isCardsOnly
    ? {
        title: CARD_WORDS.comingDueTitle,
        one: CARD_WORDS.comingDueOne,
        many: CARD_WORDS.comingDueMany,
      }
    : isMovesOnly
      ? {
          title: ACCOUNT_MOVE_WORDS.warnTitle,
          one: ACCOUNT_MOVE_WORDS.warnOne,
          many: ACCOUNT_MOVE_WORDS.warnMany,
        }
      : PROBLEM_WORDS;
  const cardStatements = useAppSelector((state) => state.runway.cardStatements);
  const links = useAppSelector((state) => state.runway.links);
  const describeDue = (due: DueCard) =>
    describeDueCard(
      getCardName(due.card, allCards),
      due,
      getMinimumDue(
        getLinkedStatement({ cardStatements, links }, due.card),
        due.dueOn,
      ),
    );
  const openPay = (due: DueCard) => {
    closeFixes();
    setPaying({ cardId: due.card.id, view: 'pay' });
  };
  const openNotShared = (fix: NotSharedFix) => {
    closeFixes();
    if (fix.kind === 'card') setPaying({ cardId: fix.id, view: 'menu' });
    else setOpenAccount({ accountId: fix.id, view: 'menu' });
  };
  const endsText =
    incomeEndsOn === null
      ? null
      : FIX_WORDS.incomeEnds(formatDateOrdinalUTC(incomeEndsOn));

  if (rows.length === 0 && !endsText) return null;
  const label = !first
    ? { before: endsText ?? '', figure: null, after: '' }
    : first.kind === 'plan'
      ? describeGroupShort(first.group, isHidden)
      : first.kind === 'notShared'
        ? {
            before: LINK_WORDS.notSharedTitle(
              first.fix.bankName,
              first.fix.name,
            ),
            figure: null,
            after: '',
          }
        : first.kind === 'email'
          ? {
              before: EMAIL_WORDS.homeSentence(first.count),
              figure: null,
              after: '',
            }
          : first.kind === 'notice'
            ? {
                before: describeNoticeWarning(first.warning),
                figure: null,
                after: '',
              }
            : first.kind === 'move'
              ? {
                  before: describeHopSummary(toHopView(first.move, accounts)),
                  figure: null,
                  after: '',
                }
              : { before: describeDue(first.due), figure: null, after: '' };
  const more = rows.length - 1;
  const moreText = rows.every(
    (row) => row.kind === 'plan' && row.group.kind === 'day',
  )
    ? `${more} more ${more === 1 ? 'day' : 'days'}`
    : `${more} more`;
  const isCounted = rows.length > 0;
  const shown = isAllShown ? rows : rows.slice(0, FIX_ROWS_SHOWN);

  if (isHidden) {
    return (
      <>
        <NeedsALookRow />
        <DetailSheet
          isOpen={isFixesOpen}
          onClose={closeFixes}
          title={words.title}
        >
          {isFixesOpen && <NeedsALookRow />}
        </DetailSheet>
      </>
    );
  }
  return (
    <>
      <Button
        type='button'
        variant='tertiary'
        className='text-foreground! h-auto min-h-11 w-full items-center justify-start gap-3 rounded-2xl border border-(--runway-warning-edge) bg-(--runway-warning-soft) px-3! py-1.5 text-left font-normal whitespace-normal'
        onClick={openFixes}
      >
        <span
          className='grid size-8 shrink-0 place-items-center rounded-full bg-(--runway-warning-edge)/40 text-(--runway-warning-ink)'
          aria-hidden='true'
        >
          <TriangleAlert className='h-4 w-4' />
        </span>
        <span className='min-w-0 flex-1 text-sm font-medium'>
          {isCounted && (
            <span className='sm:hidden'>
              {rows.length === 1 ? words.one : words.many(rows.length)}
            </span>
          )}
          <span className={join(isCounted && 'max-sm:hidden')}>
            {label.before}
            {label.figure !== null && (
              <SensitiveValue>{label.figure}</SensitiveValue>
            )}
            {label.after}
            {more > 0 && (
              <span className='text-muted-foreground font-normal whitespace-nowrap'>
                {' '}
                · {moreText}
              </span>
            )}
          </span>
        </span>
        <ChevronRight
          className='text-muted-foreground h-4 w-4 shrink-0'
          aria-hidden='true'
        />
      </Button>
      <DetailSheet
        isOpen={isFixesOpen}
        onClose={closeFixes}
        title={words.title}
        actions={<ValuesEyeButton />}
      >
        {isFixesOpen && rows.length > 0 && (
          <ul className='border-border divide-border bg-card divide-y rounded-2xl border'>
            {shown.map((row) => (
              <li
                key={getRowKey(row)}
                className='first:[&>button]:rounded-t-2xl last:[&>button]:rounded-b-2xl'
              >
                {row.kind === 'card' ? (
                  <DueCardRow
                    sentence={describeDue(row.due)}
                    note={describeDueNote(row.due)}
                    bank={{
                      name: row.due.card.issuer,
                      linkId: row.due.card.linkId,
                    }}
                    onOpen={() => openPay(row.due)}
                  />
                ) : row.kind === 'notShared' ? (
                  <NotSharedFixRow
                    fix={row.fix}
                    onOpen={() => openNotShared(row.fix)}
                  />
                ) : row.kind === 'email' ? (
                  <EmailWarningRow
                    count={row.count}
                    onOpen={() => {
                      closeFixes();
                      setIsEmailOpen(true);
                    }}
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
                ) : row.kind === 'move' ? (
                  <MoveWarningRow
                    sentence={describeHopShort(toHopView(row.move, accounts))}
                    note={describeHopHomeNote(toHopView(row.move, accounts))}
                    dayKey={row.dayKey}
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
                  {isAllShown
                    ? 'Show fewer'
                    : `Show ${rows.length - FIX_ROWS_SHOWN} more`}
                </ShowMoreButton>
              </li>
            )}
          </ul>
        )}
        {isFixesOpen && endsText !== null && <IncomeEndRow text={endsText} />}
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
      {isEmailOpen && (
        <EmailOverdueScreen
          onClose={() => {
            setIsEmailOpen(false);
            openFixes();
          }}
        />
      )}
    </>
  );
}

export default LookaheadWarnings;
