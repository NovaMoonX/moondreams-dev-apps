import { useMemo, useState, type ReactNode } from 'react';

import {
  Button,
  DropdownMenuFactories,
  Input,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  CalendarRange,
  Check,
  ChevronDown,
  CircleDashed,
  MoreHorizontal,
  Plus,
} from 'lucide-react';

import EllipsisDropdown from '@/components/EllipsisDropdown';
import FormSheet from '@/components/FormSheet';
import LazyMount from '@/components/LazyMount';
import { PillGroup } from '@/components/PillGroup';
import SearchInput from '@/components/SearchInput';
import SectionDivider from '@/components/SectionDivider';
import Subview from '@/components/Subview';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppSelector } from '@/store';
import { getDayCount, getDayDateLabel } from '@/utils/dateRangeUtils';
import { formatClockTime } from '@/utils/formatUtils';
import ModalFooterActions from '@/components/ModalFooterActions';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import {
  MEAL_DEFAULT_TIMES,
  MEAL_TYPE_LABELS,
  TIME_BLOCK_LABELS,
} from '@apps/waypoint/constants';
import { toMark } from '@apps/waypoint/marks';
import type { StagedPlacement } from '@apps/waypoint/store/actions/tripActions';
import {
  selectLiveItineraryIds,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type {
  MealType,
  TimeBlock,
  TimelineEvent,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  getPencilPartner,
  planIdeaOffers,
} from '@apps/waypoint/utils/ideaOffers';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { getEventSortTime, getEventTime } from '@apps/waypoint/utils/tripTime';

const { option } = DropdownMenuFactories;

const DAY_MS = 86_400_000;
const SEARCH_FROM_ROWS = 8;
const EAGER_DAYS = 2;
const DAY_ESTIMATE_PX = 260;
const NAMED_ON_DAY = 3;

type Meal = Exclude<MealType, 'SNACK'>;

interface Slot {
  /** `null`: it stays in "Still in Ideas". */
  dayIndex: number | null;
  mealType: Meal | null;
  startTime: string | null;
  partOfDay: TimeBlock | null;
}

interface StartPlanningSubviewProps {
  trip: TripSpace;
  events: readonly TimelineEvent[];
  onClose: () => void;
  onStart: (staged: StagedPlacement[]) => void;
}

type Sheet =
  { kind: 'days'; ideaId: string } | { kind: 'time'; ideaId: string } | null;

const MEAL_FOR_BLOCK: Record<TimeBlock, Meal> = {
  MORNING: 'BREAKFAST',
  AFTERNOON: 'LUNCH',
  EVENING: 'DINNER',
};

const weekdayFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  timeZone: 'UTC',
});

const ideaCountLabel = (count: number) =>
  `${count} ${count === 1 ? 'idea' : 'ideas'}`;

function getVotesLine(idea: TripIdea) {
  const votes = idea.voterUids.length;
  return votes === 0
    ? 'No votes yet'
    : `${votes} ${votes === 1 ? 'vote' : 'votes'}`;
}

function getSlotFor(idea: TripIdea, dayIndex: number): Slot {
  const blocks = idea.ideaDetails?.suggestedTimeBlocks ?? [];
  if (idea.ideaType === 'RESTAURANT') {
    const mealType = blocks.length === 1 ? MEAL_FOR_BLOCK[blocks[0]] : 'DINNER';
    return {
      dayIndex,
      mealType,
      startTime: MEAL_DEFAULT_TIMES[mealType],
      partOfDay: null,
    };
  }
  return {
    dayIndex,
    mealType: null,
    startTime: null,
    partOfDay: blocks.length === 1 ? blocks[0] : null,
  };
}

function IdeaPhoto({ idea, isStaged }: { idea: TripIdea; isStaged: boolean }) {
  return (
    <span
      className={join(
        'bg-muted text-muted-foreground flex h-14 w-14 shrink-0 items-center justify-center rounded-xl',
        isStaged && 'ring-primary ring-2',
      )}
    >
      <WaypointMark mark={toMark('idea', idea.ideaType)} className='h-6 w-6' />
    </span>
  );
}

const chipClass =
  "relative h-7 shrink-0 gap-1.5 whitespace-nowrap px-3 before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']";

function Chip({
  icon,
  label,
  isOn = false,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  isOn?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type='button'
      variant={isOn ? 'secondary' : 'tertiary'}
      size='sm'
      rounded='full'
      className={join(
        chipClass,
        'transition-none',
        !isOn && 'border-border border',
      )}
      aria-pressed={isOn}
      onClick={onClick}
    >
      {icon}
      {label}
    </Button>
  );
}

interface RowProps {
  idea: TripIdea;
  slot: Slot;
  dayWord: string | null;
  isStaged: boolean;
  pencilLabel: string | null;
  canPencil: boolean;
  partnerTitle: string | null;
  onToggle: () => void;
  onNotThisTime: () => void;
  onPencil: () => void;
  onOpenDays: () => void;
  onOpenTime: () => void;
}

function OfferRow({
  idea,
  slot,
  dayWord,
  isStaged,
  pencilLabel,
  canPencil,
  partnerTitle,
  onToggle,
  onNotThisTime,
  onPencil,
  onOpenDays,
  onOpenTime,
}: RowProps) {
  const adder = getMemberFirstName(
    useUserInfo(idea.addedByUid)?.displayName,
    'Someone',
  );
  const part =
    slot.mealType === null && slot.partOfDay !== null
      ? `${dayWord ?? ''} ${TIME_BLOCK_LABELS[slot.partOfDay].toLowerCase()}`.trim()
      : null;
  const meta = [adder, getVotesLine(idea), part]
    .filter((piece) => piece !== null)
    .join(' · ');
  const isOn = isStaged || pencilLabel !== null;
  return (
    <li className='py-3'>
      <div className='flex items-center gap-3'>
        <IdeaPhoto idea={idea} isStaged={isOn} />
        <div className='min-w-0 flex-1'>
          <p className='line-clamp-2 font-medium break-words'>{idea.title}</p>
          <p className='text-muted-foreground truncate text-sm'>{meta}</p>
        </div>
        <EllipsisDropdown
          ariaLabel={`More for ${idea.title}`}
          variant='tertiary'
          className="relative size-8! before:absolute before:-inset-1 before:content-['']"
          icon={<MoreHorizontal className='h-5 w-5' />}
          items={[
            option({
              label: 'Not this time',
              value: 'skip',
              description: 'Moves it to the bottom list',
            }),
            ...(canPencil && partnerTitle !== null
              ? [
                  option({
                    label:
                      pencilLabel === null
                        ? 'Pencil it in'
                        : 'Stop pencilling in',
                    value: 'pencil',
                    description: `${idea.title} and ${partnerTitle} as options to vote on`,
                  }),
                ]
              : []),
          ]}
          onItemSelect={(value) =>
            value === 'skip' ? onNotThisTime() : onPencil()
          }
        />
      </div>
      <div className='mt-2 flex flex-wrap items-center gap-2'>
        {slot.mealType !== null && slot.startTime !== null && (
          <Chip
            icon={
              <ChevronDown className='order-last h-4 w-4' aria-hidden='true' />
            }
            label={`${MEAL_TYPE_LABELS[slot.mealType]} · ${formatClockTime(slot.startTime)}`}
            onClick={onOpenTime}
          />
        )}
        {pencilLabel === null ? (
          <Chip
            icon={
              isStaged ? (
                <Check className='h-4 w-4' aria-hidden='true' />
              ) : (
                <Plus className='h-4 w-4' aria-hidden='true' />
              )
            }
            label={isStaged ? `Adding to ${dayWord}` : `Add to ${dayWord}`}
            isOn={isStaged}
            onClick={onToggle}
          />
        ) : (
          <Chip
            icon={<CircleDashed className='h-4 w-4' aria-hidden='true' />}
            label={pencilLabel}
            isOn
            onClick={onPencil}
          />
        )}
        <Chip
          icon={<CalendarRange className='h-4 w-4' aria-hidden='true' />}
          label='Other day'
          onClick={onOpenDays}
        />
      </div>
    </li>
  );
}

function RestRow({
  idea,
  onOpenDays,
}: {
  idea: TripIdea;
  onOpenDays: () => void;
}) {
  const adder = getMemberFirstName(
    useUserInfo(idea.addedByUid)?.displayName,
    'Someone',
  );
  return (
    <li className='py-3'>
      <div className='flex items-center gap-3'>
        <IdeaPhoto idea={idea} isStaged={false} />
        <div className='min-w-0 flex-1'>
          <p className='line-clamp-2 font-medium break-words'>{idea.title}</p>
          <p className='text-muted-foreground truncate text-sm'>
            {adder} · {getVotesLine(idea)}
          </p>
        </div>
      </div>
      <div className='mt-2'>
        <Chip
          icon={<CalendarRange className='h-4 w-4' aria-hidden='true' />}
          label='Add to a day'
          onClick={onOpenDays}
        />
      </div>
    </li>
  );
}

function StartPlanningSubview({
  trip,
  events,
  onClose,
  onStart,
}: StartPlanningSubviewProps) {
  const ideas = useAppSelector((state) => selectSortedIdeas(state, trip.id));
  const liveIds = useAppSelector((state) =>
    selectLiveItineraryIds(state, trip.id),
  );
  const [opening] = useState(() => {
    const planned = planIdeaOffers(trip, ideas, events, liveIds);
    const slots = [
      ...planned.days.flatMap(({ dayIndex, offers }) =>
        offers.map(
          ({ idea, mealType, startTime, partOfDay }): [string, Slot] => [
            idea.id,
            { dayIndex, mealType, startTime, partOfDay },
          ],
        ),
      ),
      ...planned.rest.map((idea): [string, Slot] => [
        idea.id,
        { dayIndex: null, mealType: null, startTime: null, partOfDay: null },
      ]),
    ];
    return { slots: Object.fromEntries(slots), ideas, liveIds };
  });
  const [slots, setSlots] = useState<Record<string, Slot>>(opening.slots);
  const [staged, setStaged] = useState<ReadonlySet<string>>(new Set());
  const [pencils, setPencils] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState<Sheet>(null);
  const [query, setQuery] = useState('');
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());

  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const ideaById = useMemo(
    () => new Map(opening.ideas.map((idea) => [idea.id, idea])),
    [opening.ideas],
  );
  const pencilled = new Set(Object.entries(pencils).flat());
  const partnerIds = new Set(Object.values(pencils));
  const stagedCount = staged.size + Object.keys(pencils).length * 2;
  const isDirty = stagedCount > 0;
  const requestClose = useDiscardGuard({
    isDirty,
    onClose,
    title: 'Leave without starting?',
    message: "What you ticked won't be added.",
    confirmText: 'Leave',
    cancelText: 'Keep going',
  });

  const weekdayOf = (dayIndex: number) =>
    weekdayFormatter.format(trip.startDate + dayIndex * DAY_MS);
  const dayRows = (dayIndex: number) =>
    Object.entries(slots)
      .filter(([id, slot]) => slot.dayIndex === dayIndex && !partnerIds.has(id))
      .flatMap(([id]) => {
        const idea = ideaById.get(id);
        return idea === undefined ? [] : [idea];
      });
  const restRows = Object.entries(slots)
    .filter(([id, slot]) => slot.dayIndex === null && !partnerIds.has(id))
    .flatMap(([id]) => {
      const idea = ideaById.get(id);
      return idea === undefined ? [] : [idea];
    });
  const matchingRest = restRows.filter(
    (idea) =>
      query.trim() === '' ||
      idea.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const hasAnyIdeas = Object.keys(slots).length > 0;

  const getOnDay = (dayIndex: number) => {
    const live = events
      .filter(
        (event) =>
          !event.isArchived && getEventTime(trip, event).dayIndex === dayIndex,
      )
      .sort((a, b) =>
        (getEventSortTime(trip, a) ?? '99:99').localeCompare(
          getEventSortTime(trip, b) ?? '99:99',
        ),
      );
    const names = live.slice(0, NAMED_ON_DAY).map((event) => {
      const { startTime } = getEventTime(trip, event);
      return startTime === null
        ? event.title
        : `${event.title} ${formatClockTime(startTime)}`;
    });
    const more = live.length - names.length;
    return {
      isTravelDay: live.some((event) => event.eventType === 'TRAVEL'),
      line:
        live.length === 0
          ? 'Nothing on it yet'
          : `${names.join(' · ')}${more > 0 ? ` · +${more}` : ''}`,
    };
  };

  const clearChoice = (ids: string[]) => {
    setStaged(
      (current) => new Set([...current].filter((id) => !ids.includes(id))),
    );
    setPencils((current) =>
      Object.fromEntries(
        Object.entries(current).filter(
          ([main, partner]) => !ids.includes(main) && !ids.includes(partner),
        ),
      ),
    );
  };
  const toggleStaged = (id: string) =>
    setStaged((current) =>
      current.has(id)
        ? new Set([...current].filter((other) => other !== id))
        : new Set([...current, id]),
    );
  const withoutIdea = (id: string) =>
    Object.fromEntries(Object.entries(slots).filter(([other]) => other !== id));
  const placeOnDay = (idea: TripIdea, dayIndex: number) => {
    const previous = slots[idea.id];
    setSlots({
      ...withoutIdea(idea.id),
      [idea.id]:
        previous !== undefined && previous.dayIndex !== null
          ? { ...previous, dayIndex }
          : getSlotFor(idea, dayIndex),
    });
    clearChoice([idea.id]);
    setStaged((current) => new Set([...current, idea.id]));
  };
  const moveToRest = (idea: TripIdea) => {
    setSlots({
      ...withoutIdea(idea.id),
      [idea.id]: {
        dayIndex: null,
        mealType: null,
        startTime: null,
        partOfDay: null,
      },
    });
    setSkipped((current) => new Set([...current, idea.id]));
    clearChoice([idea.id]);
  };
  const getPartner = (idea: TripIdea) =>
    getPencilPartner(
      idea,
      opening.ideas.filter(
        (candidate) =>
          candidate.id === idea.id ||
          (!staged.has(candidate.id) &&
            !pencilled.has(candidate.id) &&
            !skipped.has(candidate.id)),
      ),
      opening.liveIds,
    );
  const togglePencil = (idea: TripIdea) => {
    if (idea.id in pencils) {
      clearChoice([idea.id]);
      return;
    }
    const partner = getPartner(idea);
    if (partner === null) return;
    clearChoice([idea.id, partner.id]);
    setPencils((current) => ({ ...current, [idea.id]: partner.id }));
  };

  const buildStaged = (): StagedPlacement[] => {
    const adds = [...staged].flatMap((id): StagedPlacement[] => {
      const idea = ideaById.get(id);
      const slot = slots[id];
      return idea === undefined || slot === undefined || slot.dayIndex === null
        ? []
        : [{ kind: 'ADD', idea, ...slot, dayIndex: slot.dayIndex }];
    });
    const spots = Object.entries(pencils).flatMap(
      ([mainId, partnerId]): StagedPlacement[] => {
        const main = ideaById.get(mainId);
        const partner = ideaById.get(partnerId);
        const slot = slots[mainId];
        return main === undefined ||
          partner === undefined ||
          slot === undefined ||
          slot.dayIndex === null ||
          slot.mealType === null ||
          slot.startTime === null
          ? []
          : [
              {
                kind: 'PENCIL',
                ideas: [main, partner],
                dayIndex: slot.dayIndex,
                mealType: slot.mealType,
                startTime: slot.startTime,
              },
            ];
      },
    );
    return [...adds, ...spots];
  };

  const sheetIdea =
    sheet === null ? null : (ideaById.get(sheet.ideaId) ?? null);
  const sheetSlot = sheetIdea === null ? undefined : slots[sheetIdea.id];
  const closeSheet = () => setSheet(null);
  const dayOptions = Array.from({ length: dayCount }, (_, dayIndex) => ({
    value: String(dayIndex),
    label: getDayDateLabel(trip.startDate, dayIndex),
  }));

  const footerLabel =
    stagedCount === 0
      ? 'Start planning'
      : `Start planning with ${ideaCountLabel(stagedCount)}`;

  const renderDay = (dayIndex: number) => {
    const onDay = getOnDay(dayIndex);
    const rows = dayRows(dayIndex);
    return (
      <section key={dayIndex}>
        <SectionDivider
          label={`${getDayDateLabel(trip.startDate, dayIndex)}${onDay.isTravelDay ? ' · travel day' : ''}`}
        />
        <p className='text-muted-foreground mt-2 text-[13px] leading-[18px]'>
          {onDay.line}
        </p>
        {rows.length > 0 && (
          <ul className='divide-border divide-y'>
            {rows.map((idea) => {
              const slot = slots[idea.id];
              const partner = ideaById.get(pencils[idea.id] ?? '') ?? null;
              const day = slot.dayIndex ?? dayIndex;
              const partnerTitle = getPartner(idea)?.title ?? null;
              return (
                <OfferRow
                  key={idea.id}
                  idea={idea}
                  slot={slot}
                  dayWord={weekdayOf(day)}
                  isStaged={staged.has(idea.id)}
                  pencilLabel={
                    partner === null || slot.mealType === null
                      ? null
                      : `Pencilling in ${MEAL_TYPE_LABELS[slot.mealType]} · ${weekdayOf(day)}`
                  }
                  canPencil={slot.mealType !== null}
                  partnerTitle={partner === null ? partnerTitle : partner.title}
                  onToggle={() => {
                    clearChoice([idea.id]);
                    toggleStaged(idea.id);
                  }}
                  onNotThisTime={() => moveToRest(idea)}
                  onPencil={() => togglePencil(idea)}
                  onOpenDays={() => setSheet({ kind: 'days', ideaId: idea.id })}
                  onOpenTime={() => setSheet({ kind: 'time', ideaId: idea.id })}
                />
              );
            })}
          </ul>
        )}
      </section>
    );
  };

  return (
    <Subview overlay title='Start planning' onClose={requestClose}>
      <div className='space-y-6 pb-6'>
        <p className='text-muted-foreground text-pretty'>
          The group&apos;s favorite ideas on days with room: a day someone
          named, food at an open meal. Nothing is added until you tap Start
          planning.
        </p>
        {hasAnyIdeas ? (
          <>
            {Array.from({ length: dayCount }, (_, dayIndex) => (
              <LazyMount
                key={dayIndex}
                estimatedHeight={DAY_ESTIMATE_PX}
                eager={dayIndex < EAGER_DAYS}
              >
                {renderDay(dayIndex)}
              </LazyMount>
            ))}
            {restRows.length > 0 && (
              <section className='space-y-2'>
                <SectionDivider label={`Still in Ideas · ${restRows.length}`} />
                {restRows.length >= SEARCH_FROM_ROWS && (
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder='Search these ideas'
                  />
                )}
                <ul className='divide-border divide-y'>
                  {matchingRest.map((idea) => (
                    <RestRow
                      key={idea.id}
                      idea={idea}
                      onOpenDays={() =>
                        setSheet({ kind: 'days', ideaId: idea.id })
                      }
                    />
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          <p className='text-muted-foreground'>
            No ideas to place yet. You can start with an empty plan.
          </p>
        )}
        <FormSheet
          isOpen={sheet?.kind === 'days' && sheetIdea !== null}
          onClose={closeSheet}
          title='Pick a day'
        >
          {sheetIdea !== null && (
            <div className='space-y-3'>
              <p className='text-muted-foreground text-sm'>{sheetIdea.title}</p>
              <PillGroup
                label='Day'
                options={dayOptions}
                value={
                  sheetSlot?.dayIndex == null
                    ? null
                    : String(sheetSlot.dayIndex)
                }
                onChange={(value) => {
                  placeOnDay(sheetIdea, Number(value));
                  closeSheet();
                }}
              />
            </div>
          )}
        </FormSheet>
        <FormSheet
          isOpen={sheet?.kind === 'time' && sheetSlot?.mealType != null}
          onClose={closeSheet}
          title='Pick a time'
        >
          {sheetIdea !== null && sheetSlot?.mealType != null && (
            <div className='space-y-3'>
              <p className='text-muted-foreground text-sm'>
                {sheetIdea.title} stays{' '}
                {MEAL_TYPE_LABELS[sheetSlot.mealType].toLowerCase()}; only the
                time changes.
              </p>
              <Input
                type='time'
                aria-label={`${MEAL_TYPE_LABELS[sheetSlot.mealType]} time`}
                variant='outline'
                value={sheetSlot.startTime ?? ''}
                onChange={(change) => {
                  const value = change.target.value;
                  if (value === '') return;
                  setSlots((current) => ({
                    ...current,
                    [sheetIdea.id]: {
                      ...current[sheetIdea.id],
                      startTime: value,
                    },
                  }));
                }}
              />
              <ModalFooterActions
                rightActions={
                  <Button type='button' onClick={closeSheet}>
                    Done
                  </Button>
                }
              />
            </div>
          )}
        </FormSheet>
      </div>
      <ModalFooterActions
        rightActions={
          <Button
            type='button'
            className='h-11 w-full'
            onClick={() => onStart(buildStaged())}
          >
            {footerLabel}
          </Button>
        }
      />
    </Subview>
  );
}

export default StartPlanningSubview;
