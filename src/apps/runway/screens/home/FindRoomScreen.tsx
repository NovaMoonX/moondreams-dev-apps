import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import {
  Check,
  ChevronDown,
  House,
  Loader,
  PiggyBank,
  Smile,
} from 'lucide-react';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import WhyList from '@/components/debug/WhyList';
import DetailSheet from '@/components/DetailSheet';
import EmptyCard from '@/components/EmptyCard';
import SensitiveValue from '@/components/SensitiveValue';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose, useBackStep } from '@/hooks/useBackHistory';
import { useLeaveFlowGuard } from '@/hooks/useLeaveFlowGuard';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCentsShort } from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { joinNames, PLAN_ROOM_WORDS as WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useSaveRoom, useStartAgain } from '@apps/runway/hooks/useSaveRoom';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getRoomFreeMonths,
  getRoomLeftCents,
  selectPauseAdds,
  isRoomFound,
  selectPlanRoom,
  selectPlanRoomInput,
  type PlanRoom,
  type RoomMust,
  type RoomOption,
  type RoomStep,
} from '@apps/runway/store/selectors/planRoomSelectors';
import {
  selectIsLedgerReady,
  selectIsPlanItemsLoaded,
  selectItemLooks,
} from '@apps/runway/store/selectors/runwaySelectors';
import { useRunwayUrlState } from '@apps/runway/useRunwayUrlState';

interface FindRoomScreenProps {
  onClose: () => void;
}

const STEPS: RoomStep[] = ['want', 'should'];
const STEP_LOOKS = {
  want: {
    title: WORDS.wantTitle,
    line: WORDS.wantLine,
    icon: Smile,
    mark: 'bg-(--runway-want-tint) text-(--runway-want-ink)',
  },
  should: {
    title: WORDS.shouldTitle,
    line: WORDS.shouldLine,
    icon: PiggyBank,
    mark: 'bg-(--runway-should-tint) text-(--runway-should-ink)',
  },
};
const BILLS_SHOWN = 2;

/** Helps close the gap when what repeats asks for more than the pay: the person picks what can wait, and one button saves it all. */
function FindRoomScreen({ onClose }: FindRoomScreenProps) {
  const today = todayAsUtcDate(useNow(60_000));
  const { isHidden } = useValuesHidden();
  const { leaveViewForTab } = useRunwayUrlState();
  const isItemsLoaded = useAppSelector(selectIsPlanItemsLoaded);
  const isLedgerReady = useAppSelector(selectIsLedgerReady);
  const isLoaded = isItemsLoaded && isLedgerReady;
  const input = useAppSelector((state) => selectPlanRoomInput(state, today));
  const room = useAppSelector((state) => selectPlanRoom(state, today));
  const freeCents = useAppSelector((state) => {
    const { hasMoney, freeToSpendCents } = selectBalances(state);
    return hasMoney ? freeToSpendCents : null;
  });
  const save = useSaveRoom();
  const startAgain = useStartAgain();
  const pauses = useAppSelector((state) => selectPauseAdds(state, today));
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const doorRef = useRef<(() => void) | null>(null);

  const picks = room.options.filter(({ id }) => picked.has(id));
  const requestLeave = useLeaveFlowGuard({
    hasActed: picks.length > 0,
    onLeave: () => {
      flushSync(() => setIsLeaving(true));
      // The question's history entry is still being stepped over, and a pop drops an address written during it.
      afterBackLayersClose(
        () => window.setTimeout(doorRef.current ?? onClose),
        { keepsPage: true },
      );
    },
    title: WORDS.leaveTitle,
    message: WORDS.leaveMessage,
  });
  const leave = (door: (() => void) | null = null) => {
    doorRef.current = door;
    void requestLeave();
  };
  // The view lives in the address, so Back must not pop the page's own entry while it asks.
  useBackStep(picks.length > 0 && !isLeaving, () => leave());
  const setPicks = (ids: readonly string[], isOn: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      ids.forEach((id) => (isOn ? next.add(id) : next.delete(id)));
      return next;
    });

  const pickedIds = new Set(picks.map(({ id }) => id));
  const { payCents, gapCents } = room;
  const leftCents =
    payCents === null ? 0 : getRoomLeftCents(input, payCents, pickedIds);
  const bestLeftCents =
    payCents === null
      ? 0
      : getRoomLeftCents(
          input,
          payCents,
          new Set(room.options.map(({ id }) => id)),
        );

  const foundPercent =
    gapCents > 0 ? Math.round(((gapCents - leftCents) / gapCents) * 100) : 0;
  const getFooterLine = () => {
    if (isRoomFound(leftCents)) return WORDS.footerFits;
    const left = formatCentsShort(leftCents);
    return leftCents <= 1_000 ? WORDS.onlyLeft(left) : WORDS.toFind(left);
  };

  const use = async () => {
    setIsSaving(true);
    if (await save(picks, leftCents)) onClose();
    else setIsSaving(false);
  };

  const renderBody = () => {
    if (!isLoaded) {
      return (
        <EmptyCard icon={<Loader className='h-5 w-5 animate-spin' />}>
          Getting your plan ready.
        </EmptyCard>
      );
    }
    if (isHidden) {
      return (
        <>
          <NeedsALookRow />
          {/* The header draws its eye only while the page holds a private figure. */}
          <span hidden>
            <SensitiveValue>{null}</SensitiveValue>
          </span>
        </>
      );
    }
    if (payCents === null) {
      return <EmptyCard icon={'\u{1F4B5}'}>{WORDS.noFigure}</EmptyCard>;
    }
    const paused = (
      <PausedCard
        pauses={pauses}
        askCents={room.askCents}
        payCents={payCents}
        onStart={(pause) => void startAgain(pause.itemId)}
      />
    );
    if (!room.isOver) {
      return (
        <div className='space-y-4'>
          <EmptyCard icon={'\u{2705}'}>{WORDS.nothingToFind}</EmptyCard>
          {paused}
        </div>
      );
    }
    const months = getRoomFreeMonths(freeCents, leftCents, payCents);
    // The footer already says what is left, so the door names a figure only when it differs.
    const doorLine =
      bestLeftCents === leftCents
        ? WORDS.noOptions
        : WORDS.shortAnyway(formatCentsShort(bestLeftCents));
    const bills = room.musts
      .filter(({ kind }) => kind === 'bill')
      .slice(0, BILLS_SHOWN);
    return (
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm text-pretty'>
          <SensitiveValue>
            {WORDS.lead(
              formatCentsShort(room.askCents),
              formatCentsShort(payCents),
            )}
          </SensitiveValue>
        </p>
        {STEPS.map((step) => (
          <GroupCard
            key={step}
            step={step}
            options={room.options.filter((option) => option.step === step)}
            picked={picked}
            onPick={setPicks}
          />
        ))}
        {months !== null && (
          <p className='text-muted-foreground text-sm text-pretty'>
            {WORDS.freeCovers(months)}
          </p>
        )}
        {paused}
        <BillsCard bills={bills} />
        {!isRoomFound(bestLeftCents) && (
          <section className='bg-card border-border space-y-3 rounded-2xl border p-4'>
            <p className='text-sm text-pretty'>
              <SensitiveValue>{doorLine}</SensitiveValue>
            </p>
            {[
              { words: WORDS.payDoor, section: 'income' as const },
              { words: WORDS.mustDoor, section: 'priority' as const },
            ].map(({ words, section }) => (
              <Button
                key={section}
                type='button'
                variant='secondary'
                className='h-10 w-full'
                onClick={() =>
                  leave(() => void leaveViewForTab('plan', section))
                }
              >
                {words}
              </Button>
            ))}
          </section>
        )}
      </div>
    );
  };

  return (
    <Subview
      title={WORDS.title}
      onClose={() => leave()}
      headerAction={<ValuesEyeButton />}
      overlay
    >
      <div className='flex flex-1 flex-col gap-4'>
        {renderBody()}
        {isLoaded && (
          <BehindTheScenesRow
            label={WORDS.debugRow}
            subtitle={WORDS.debugSub}
            onClick={() => setIsWhyOpen(true)}
          />
        )}
        {isLoaded && !isHidden && room.isOver && room.options.length > 0 && (
          <div className='form-footer space-y-2'>
            <div
              role='progressbar'
              aria-label={WORDS.barLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={foundPercent}
              className='bg-muted h-2 overflow-hidden rounded-full'
            >
              <div
                className='bg-primary h-full rounded-full transition-[width] motion-reduce:transition-none'
                style={{ width: `${foundPercent}%` }}
              />
            </div>
            <p
              className='text-center text-sm font-medium tabular-nums'
              aria-live='polite'
            >
              <SensitiveValue>{getFooterLine()}</SensitiveValue>
            </p>
            <Button
              type='button'
              className='h-11 w-full'
              disabled={picks.length === 0 || isSaving}
              onClick={() => void use()}
            >
              {picks.length > 0 && !isRoomFound(leftCents)
                ? WORDS.useSoFar
                : WORDS.use}
            </Button>
          </div>
        )}
      </div>
      <WhySheet
        isOpen={isWhyOpen}
        onClose={() => setIsWhyOpen(false)}
        room={room}
        horizonCents={input.horizonMonthCents}
      />
    </Subview>
  );
}

interface GroupCardProps {
  step: RoomStep;
  options: RoomOption[];
  picked: ReadonlySet<string>;
  onPick: (ids: readonly string[], isOn: boolean) => void;
}

function GroupCard({ step, options, picked, onPick }: GroupCardProps) {
  const [isChoosing, setIsChoosing] = useState(false);
  if (options.length === 0) return null;
  const { title, line, icon: Icon, mark } = STEP_LOOKS[step];
  const chosen = options.filter(({ id }) => picked.has(id));
  const named = chosen.length > 0 ? chosen : options;
  const cents = named.reduce((sum, option) => sum + option.freesCents, 0);
  const isGoals = step === 'should';
  const isAll = chosen.length === options.length;
  const isSome = chosen.length > 0 && !isAll;
  const done = isGoals ? WORDS.stopped : WORDS.paused;
  const bills = chosen.filter(({ kind }) => kind === 'bill');
  const getButtonWords = () => {
    if (isAll) return done;
    if (isSome) {
      return (isGoals ? WORDS.stopEvery : WORDS.pauseEvery)(options.length);
    }
    return isGoals ? WORDS.stopSaving : WORDS.pauseAll;
  };

  return (
    <section className='bg-card border-border rounded-2xl border'>
      <div className='flex gap-3 p-4'>
        <span
          className={join(
            'grid size-9 shrink-0 place-items-center rounded-full max-[359px]:hidden',
            mark,
          )}
          aria-hidden='true'
        >
          <Icon className='h-5 w-5' />
        </span>
        <div className='min-w-0 flex-1 space-y-2'>
          <h2 className='font-semibold text-pretty'>{title}</h2>
          <p className='text-muted-foreground text-sm text-pretty'>
            <SensitiveValue>
              {WORDS.groupLine(
                joinNames(named.map(({ name }) => name)),
                formatCentsShort(cents),
              )}
            </SensitiveValue>{' '}
            {line}
          </p>
          {bills.length > 0 && (
            <p className='text-muted-foreground text-sm text-pretty'>
              <SensitiveValue>
                {WORDS.billNote(joinNames(bills.map(({ name }) => name)))}
              </SensitiveValue>
            </p>
          )}
          {isSome && (
            <p className='text-sm font-medium'>
              {WORDS.someOf(chosen.length, options.length, done)}
            </p>
          )}
          <div className='flex flex-wrap items-center gap-x-1 gap-y-1'>
            <Button
              type='button'
              variant={isAll ? 'primary' : 'secondary'}
              rounded='full'
              aria-pressed={isAll}
              className='h-10 gap-1 px-4 text-sm transition-none'
              onClick={() =>
                onPick(
                  options.map(({ id }) => id),
                  !isAll,
                )
              }
            >
              {isAll && <Check className='h-4 w-4' aria-hidden='true' />}
              {getButtonWords()}
            </Button>
            {options.length > 1 && (
              <Button
                type='button'
                variant='tertiary'
                aria-expanded={isChoosing}
                className='text-muted-foreground! h-10 gap-1 px-1! text-sm font-normal'
                onClick={() => setIsChoosing((open) => !open)}
              >
                {WORDS.chooseWhich}
                <ChevronDown
                  className={join('h-4 w-4', isChoosing && 'rotate-180')}
                  aria-hidden='true'
                />
              </Button>
            )}
          </div>
        </div>
      </div>
      {isChoosing && (
        <ul className='divide-border border-border divide-y border-t'>
          {options.map((option) => (
            <OptionRow
              key={option.id}
              option={option}
              isPicked={picked.has(option.id)}
              onToggle={() => onPick([option.id], !picked.has(option.id))}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface OptionRowProps {
  option: RoomOption;
  isPicked: boolean;
  onToggle: () => void;
}

function OptionRow({ option, isPicked, onToggle }: OptionRowProps) {
  const looks = useAppSelector(selectItemLooks);
  // A goal wears the words of the act its own page offers.
  const isGoal = option.kind === 'goal';
  const offWord = isGoal ? WORDS.stopSaving : WORDS.pause;
  const onWord = isGoal ? WORDS.stopped : WORDS.paused;
  const label = isGoal ? WORDS.stopLabel : WORDS.pauseLabel;
  return (
    <li className='flex items-center gap-3 px-4 py-2 max-[359px]:gap-2 max-[359px]:px-3'>
      <span className='contents max-[359px]:[&>*]:size-8'>
        <ItemBadge
          name={option.name}
          emoji={looks.get(option.id)?.emoji ?? null}
          itemId={option.id}
        />
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-sm font-medium'>
          {option.name}
        </span>
        <span className='text-muted-foreground block truncate text-[13px]'>
          <SensitiveValue>
            {WORDS.frees(formatCentsShort(option.freesCents))}
          </SensitiveValue>
        </span>
      </span>
      <Button
        type='button'
        variant={isPicked ? 'primary' : 'secondary'}
        rounded='full'
        aria-pressed={isPicked}
        aria-label={label(option.name)}
        className='h-10 shrink-0 gap-1 px-3 text-sm transition-none max-[359px]:px-2.5 max-[359px]:text-[13px]'
        onClick={onToggle}
      >
        {isPicked && (
          <Check className='h-4 w-4 max-[359px]:hidden' aria-hidden='true' />
        )}
        <span className={isGoal && !isPicked ? 'max-[359px]:hidden' : ''}>
          {isPicked ? onWord : offWord}
        </span>
        {isGoal && !isPicked && (
          <span className='min-[360px]:hidden'>{WORDS.stop}</span>
        )}
      </Button>
    </li>
  );
}

interface PausedCardProps {
  pauses: ReturnType<typeof selectPauseAdds>;
  askCents: number;
  payCents: number;
  onStart: (pause: PausedCardProps['pauses'][number]) => void;
}

function PausedCard({ pauses, askCents, payCents, onStart }: PausedCardProps) {
  const looks = useAppSelector(selectItemLooks);
  if (pauses.length === 0) return null;
  return (
    <section className='bg-card border-border rounded-2xl border'>
      <h2 className='p-4 pb-2 font-semibold'>{WORDS.pausedTitle}</h2>
      <ul className='divide-border divide-y'>
        {pauses.map((pause) => {
          const over = askCents + pause.addsCents - payCents;
          return (
            <li
              key={pause.itemId}
              className='flex items-center gap-3 px-4 py-2 max-[359px]:gap-2 max-[359px]:px-3'
            >
              <span className='contents max-[359px]:hidden'>
                <ItemBadge
                  name={pause.name}
                  emoji={looks.get(pause.itemId)?.emoji ?? null}
                  itemId={pause.itemId}
                />
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block truncate text-sm font-medium'>
                  {pause.name}
                </span>
                <span className='text-muted-foreground block text-[13px] text-pretty'>
                  <SensitiveValue>
                    {WORDS.frees(formatCentsShort(pause.addsCents))}
                  </SensitiveValue>
                </span>
                {!isRoomFound(over) && (
                  <span className='text-muted-foreground block text-[13px] text-pretty'>
                    <SensitiveValue>
                      {WORDS.addsOver(formatCentsShort(over))}
                    </SensitiveValue>
                  </span>
                )}
              </span>
              <Button
                type='button'
                variant='secondary'
                rounded='full'
                aria-label={WORDS.startAgainLabel(pause.name)}
                className='h-10 shrink-0 px-3 text-sm max-[359px]:text-[13px]'
                onClick={() => onStart(pause)}
              >
                {WORDS.startAgain}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function BillsCard({ bills }: { bills: RoomMust[] }) {
  if (bills.length === 0) return null;
  return (
    <section className='bg-card border-border flex gap-3 rounded-2xl border p-4'>
      <span
        className='bg-muted text-foreground grid size-9 shrink-0 place-items-center rounded-full max-[359px]:hidden'
        aria-hidden='true'
      >
        <House className='h-5 w-5' />
      </span>
      <div className='min-w-0 flex-1 space-y-2'>
        <h2 className='font-semibold'>{WORDS.billsTitle}</h2>
        <p className='text-muted-foreground text-sm text-pretty'>
          <SensitiveValue>
            {WORDS.billsLine(
              bills.map(
                ({ name, monthCents }) =>
                  `${name} ${formatCentsShort(monthCents)}`,
              ),
            )}
          </SensitiveValue>
        </p>
      </div>
    </section>
  );
}

interface WhySheetProps {
  isOpen: boolean;
  onClose: () => void;
  room: PlanRoom;
  horizonCents: number;
}

function WhySheet({ isOpen, onClose, room, horizonCents }: WhySheetProps) {
  const { isHidden } = useValuesHidden();
  const money = (cents: number) =>
    isHidden ? '••••' : formatCentsShort(cents);
  const lists = [
    {
      title: WORDS.debugPay,
      items: room.paySources.map(({ id, name, monthCents }) => ({
        id,
        label: name,
        detail: money(monthCents),
      })),
    },
    {
      title: WORDS.debugAsks,
      items: [
        ...room.counted.map(({ id, name, priority, monthCents }) => ({
          id,
          label: name,
          detail: `${money(monthCents)} · ${priority}`,
        })),
        {
          id: 'horizon',
          label: WORDS.debugHorizon,
          detail: money(horizonCents),
        },
      ],
    },
    { title: WORDS.debugLeftOut, items: room.leftOut.map(toWhyItem) },
  ];
  return (
    <DetailSheet isOpen={isOpen} onClose={onClose} title={WORDS.debugTitle}>
      <div className='space-y-4'>
        {lists.map(({ title, items }) => (
          <div key={title} className='space-y-1'>
            <h3 className='text-sm font-medium'>{title}</h3>
            <WhyList items={items} />
          </div>
        ))}
      </div>
    </DetailSheet>
  );
}

const toWhyItem = ({ id, name, detail }: PlanRoom['leftOut'][number]) => ({
  id,
  label: name,
  detail,
});

export default FindRoomScreen;
