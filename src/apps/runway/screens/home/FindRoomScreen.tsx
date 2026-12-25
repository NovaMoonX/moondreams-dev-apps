import { useRef, useState } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { Check, ChevronRight, Loader } from 'lucide-react';

import BehindTheScenesRow from '@/components/debug/BehindTheScenesRow';
import WhyList from '@/components/debug/WhyList';
import DetailSheet from '@/components/DetailSheet';
import EmptyCard from '@/components/EmptyCard';
import Subview from '@/components/Subview';
import ValuesEyeButton from '@/components/ValuesEyeButton';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useLeaveFlowGuard } from '@/hooks/useLeaveFlowGuard';
import { useNow } from '@/hooks/useNow';
import { useValuesHidden } from '@/hooks/useValuesHidden';
import { useAppSelector } from '@/store';
import { formatCentsShort } from '@/utils/moneyUtils';
import ItemBadge from '@apps/runway/components/ItemBadge';
import NeedsALookRow from '@apps/runway/components/NeedsALookRow';
import { PLAN_ROOM_WORDS as WORDS } from '@apps/runway/constants';
import { todayAsUtcDate } from '@apps/runway/engine/dates';
import { useSaveRoom } from '@apps/runway/hooks/useSaveRoom';
import { selectBalances } from '@apps/runway/store/selectors/billCoverSelectors';
import {
  getRoomFreeMonths,
  getRoomLeftCents,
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

const MUST_SECTIONS = {
  bill: 'bills',
  envelope: 'envelopes',
  goal: 'goals',
} as const;
const STEPS: RoomStep[] = ['want', 'should'];
const STEP_WORDS = {
  want: { title: WORDS.wantTitle, line: WORDS.wantLine },
  should: { title: WORDS.shouldTitle, line: WORDS.shouldLine },
};
const MUSTS_SHOWN = 3;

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
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  const [isWhyOpen, setIsWhyOpen] = useState(false);
  const doorRef = useRef<(() => void) | null>(null);

  const picks = room.options.filter(({ id }) => picked.has(id));
  const requestLeave = useLeaveFlowGuard({
    hasActed: picks.length > 0,
    // The question's history entry is still being stepped over, and a pop drops an address written during it.
    onLeave: () =>
      afterBackLayersClose(
        () => window.setTimeout(doorRef.current ?? onClose),
        { keepsPage: true },
      ),
    title: WORDS.leaveTitle,
    message: WORDS.leaveMessage,
  });
  const leave = (door: (() => void) | null = null) => {
    doorRef.current = door;
    void requestLeave();
  };
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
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
    if (isHidden) return <NeedsALookRow />;
    if (payCents === null || !room.isOver) {
      return (
        <EmptyCard icon={payCents === null ? '\u{1F4B5}' : '\u{2705}'}>
          {payCents === null ? WORDS.noFigure : WORDS.nothingToFind}
        </EmptyCard>
      );
    }
    const found = gapCents - leftCents;
    const months = getRoomFreeMonths(freeCents, leftCents, payCents);
    // The bar and the footer already say what is left, so the door names a figure only when it differs.
    const doorLine = () => {
      if (room.options.length === 0) return WORDS.noOptions;
      if (bestLeftCents === leftCents) return WORDS.shortStill;
      return WORDS.shortAnyway(formatCentsShort(bestLeftCents));
    };
    return (
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm text-pretty'>
          {WORDS.lead(
            formatCentsShort(room.askCents),
            formatCentsShort(payCents),
          )}
        </p>
        <div className='bg-card border-border space-y-2 rounded-2xl border p-4'>
          <p className='text-lg font-semibold tabular-nums'>
            {isRoomFound(leftCents)
              ? WORDS.found
              : leftCents <= 1_000
                ? WORDS.onlyLeft(formatCentsShort(leftCents))
                : WORDS.toFind(formatCentsShort(leftCents))}
          </p>
          <div
            role='progressbar'
            aria-label={WORDS.barLabel}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round((found / gapCents) * 100)}
            className='bg-muted h-2.5 overflow-hidden rounded-full'
          >
            <div
              className='bg-primary h-full rounded-full transition-[width] motion-reduce:transition-none'
              style={{ width: `${(found / gapCents) * 100}%` }}
            />
          </div>
        </div>
        {STEPS.map((step) => (
          <StepCard
            key={step}
            step={step}
            options={room.options.filter((option) => option.step === step)}
            picked={picked}
            onToggle={toggle}
          />
        ))}
        {months !== null && (
          <p className='text-muted-foreground text-sm text-pretty'>
            {WORDS.freeCovers(months)}
          </p>
        )}
        {!isRoomFound(bestLeftCents) && (
          <DoorCard
            line={doorLine()}
            musts={room.musts.slice(0, MUSTS_SHOWN)}
            onOpenMust={(kind) =>
              leave(() => void leaveViewForTab('plan', MUST_SECTIONS[kind]))
            }
            onOpenPay={() =>
              leave(() => void leaveViewForTab('plan', 'income'))
            }
          />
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
            <p
              className='text-center text-sm font-medium tabular-nums'
              aria-live='polite'
            >
              {isRoomFound(leftCents)
                ? WORDS.footerFits
                : WORDS.toFind(formatCentsShort(leftCents))}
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

interface StepCardProps {
  step: RoomStep;
  options: RoomOption[];
  picked: ReadonlySet<string>;
  onToggle: (id: string) => void;
}

function StepCard({ step, options, picked, onToggle }: StepCardProps) {
  const looks = useAppSelector(selectItemLooks);
  if (options.length === 0) return null;
  return (
    <section className='bg-card border-border rounded-2xl border'>
      <div className='space-y-0.5 px-4 pt-3 pb-1'>
        <h2 className='font-medium'>{STEP_WORDS[step].title}</h2>
        <p className='text-muted-foreground text-[13px]'>
          {STEP_WORDS[step].line}
        </p>
      </div>
      <ul className='divide-border divide-y'>
        {options.map((option) => {
          const isPicked = picked.has(option.id);
          // A goal wears the words of the act its own page offers.
          const isGoal = option.kind === 'goal';
          const offWord = isGoal ? WORDS.stopSaving : WORDS.pause;
          const onWord = isGoal ? WORDS.stopped : WORDS.paused;
          const label = isGoal ? WORDS.stopLabel : WORDS.pauseLabel;
          return (
            <li key={option.id} className='flex items-center gap-3 px-4 py-2'>
              <ItemBadge
                name={option.name}
                emoji={looks.get(option.id)?.emoji ?? null}
                itemId={option.id}
              />
              <span className='min-w-0 flex-1'>
                <span className='block text-sm font-medium break-words'>
                  {option.name}
                </span>
                <span className='text-muted-foreground block text-[13px]'>
                  {WORDS.frees(formatCentsShort(option.freesCents))}
                  {option.kind === 'bill' && ` · ${WORDS.billNote}`}
                </span>
              </span>
              <Button
                type='button'
                variant={isPicked ? 'primary' : 'secondary'}
                rounded='full'
                aria-pressed={isPicked}
                aria-label={label(option.name)}
                className={join(
                  'h-10 shrink-0 gap-1 px-3 text-sm transition-none',
                )}
                onClick={() => onToggle(option.id)}
              >
                {isPicked && <Check className='h-4 w-4' aria-hidden='true' />}
                {isPicked ? onWord : offWord}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface DoorCardProps {
  line: string;
  musts: RoomMust[];
  onOpenMust: (kind: RoomMust['kind']) => void;
  onOpenPay: () => void;
}

function DoorCard({ line, musts, onOpenMust, onOpenPay }: DoorCardProps) {
  const looks = useAppSelector(selectItemLooks);
  return (
    <section className='bg-card border-border space-y-3 rounded-2xl border p-4'>
      <p className='text-sm text-pretty'>{line}</p>
      {musts.length > 0 && (
        <div>
          <h2 className='text-muted-foreground text-[13px]'>
            {WORDS.mustsTitle}
          </h2>
          <ul className='divide-border divide-y'>
            {musts.map((must) => (
              <li key={must.id}>
                <Button
                  type='button'
                  variant='tertiary'
                  className='text-foreground! h-auto min-h-11 w-full justify-start gap-3 px-0! font-normal whitespace-normal'
                  onClick={() => onOpenMust(must.kind)}
                >
                  <ItemBadge
                    name={must.name}
                    emoji={looks.get(must.id)?.emoji ?? null}
                    itemId={must.id}
                  />
                  <span className='min-w-0 flex-1 text-left'>
                    <span className='block break-words'>{must.name}</span>
                    <span className='text-muted-foreground block text-[13px] tabular-nums'>
                      {WORDS.frees(formatCentsShort(must.monthCents))}
                    </span>
                  </span>
                  <ChevronRight
                    className='text-muted-foreground h-4 w-4 shrink-0'
                    aria-hidden='true'
                  />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button
        type='button'
        variant='secondary'
        className='h-10 w-full'
        onClick={onOpenPay}
      >
        {WORDS.payDoor}
      </Button>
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
