import { useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import {
  ChevronRight,
  Images,
  ListChecks,
  Luggage,
  ThumbsUp,
  Megaphone,
  PlaneTakeoff,
  UserPlus,
  CalendarX,
  CircleDashed,
  Users,
  Ticket,
  Wallet,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';

import AppCheckbox from '@/components/AppCheckbox';
import DetailSheet from '@/components/DetailSheet';
import SectionHeader from '@/components/SectionHeader';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { afterBackLayersClose } from '@/hooks/useBackHistory';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { useNow } from '@/hooks/useNow';
import { useUserInfo } from '@/hooks/useUserInfo';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, useAppSelector } from '@/store';
import { getDayCount, getLocalDayIndex } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import {
  ANNOUNCEMENT_SEVERITY_LABELS,
  TIME_BLOCK_LABELS,
} from '@apps/waypoint/constants';
import { formatCloseOutRange } from '@apps/waypoint/components/closeOutFormat';
import { OtherOptionsSheet } from '@apps/waypoint/components/OtherOptions';
import AddToWallet from '@apps/waypoint/components/AddToWallet';
import AlbumSheet from '@apps/waypoint/components/AlbumSheet';
import { PackingSuggestionsSheet } from '@apps/waypoint/components/PackingSuggestionsEntry';
import SettleClosedSubview from '@apps/waypoint/components/SettleClosedSubview';
import WaitingOnSheet from '@apps/waypoint/components/WaitingOnSheet';
import WelcomeBlock from '@apps/waypoint/components/WelcomeBlock';
import { toMinute, useHeadsUpBase } from '@apps/waypoint/hooks/useHeadsUp';
import { usePackingSuggestions } from '@apps/waypoint/hooks/usePackingSuggestions';
import { usePayerMembers } from '@apps/waypoint/hooks/usePayerMembers';
import { useTravelAsk } from '@apps/waypoint/hooks/useTravelAsk';
import { useWelcome } from '@apps/waypoint/hooks/useWelcome';
import { dismissAnnouncement } from '@apps/waypoint/store/actions/announcementActions';
import { toggleChecklistItem } from '@apps/waypoint/store/actions/checklistActions';
import { closeWalletOffer } from '@apps/waypoint/store/actions/tripPrefsActions';
import {
  selectNeedsYou,
  selectPackingRow,
  type PayRow,
  type ToDoRow,
} from '@apps/waypoint/store/needsYouSelectors';
import {
  selectExpenseCloseDays,
  selectOptionVotesWaiting,
} from '@apps/waypoint/store/selectors';
import { selectTripSoFar } from '@apps/waypoint/store/tripSoFarSelectors';
import { selectWaitingOn } from '@apps/waypoint/store/waitingOnSelectors';
import type { Announcement, TripSpace } from '@apps/waypoint/types';
import {
  getDueInfo,
  getShortName,
  getWhoLabel,
} from '@apps/waypoint/utils/checklistDue';
import {
  formatPhotosAddedCount,
  getAlbumAsk,
  getPhotosAddedCount,
  type AlbumAsk,
} from '@apps/waypoint/utils/albumAsk';
import { buildHeadsUp } from '@apps/waypoint/utils/headsUp';
import { sortIntoBatches } from '@apps/waypoint/utils/closeOutBatches';
import {
  canEditExistingItem,
  hasTripRole,
} from '@apps/waypoint/utils/roleGuards';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import { toTripDayTime } from '@apps/waypoint/utils/tripTime';
import { getDeviceWallet } from '@apps/waypoint/utils/walletDevice';

const WALLET_OFFER_LEAD_DAYS = 3;
const FOR_YOU_SHOWN = 4;
const PAY_SHOWN = 3;
const NO_LEFT_IDS: string[] = [];

const parseLeftIds = (stored: unknown): string[] | null =>
  Array.isArray(stored) && stored.every((id) => typeof id === 'string')
    ? (stored as string[])
    : null;

const formatMoney = (amount: number) => {
  const cents = Math.round(amount * 100) / 100;
  return formatCloseOutRange({ min: cents, max: cents }, 'USD');
};

const joinNames = (names: string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const ALBUM_ROW_WORDS: Record<AlbumAsk, { title: string; meta: string }> = {
  SET_UP: {
    title: 'Set up a shared album',
    meta: 'One link for everyone’s photos',
  },
  TODAY: {
    title: 'Add today’s photos',
    meta: 'To the shared album, while the day is fresh',
  },
  AFTER: {
    title: 'Add your photos',
    meta: 'Everyone’s trip photos in one place',
  },
};

const getAlbumMeta = (ask: AlbumAsk, trip: TripSpace, uid: string) => {
  const role = trip.members[uid]?.role;
  if (ask !== 'AFTER' || (role !== 'ADMIN' && role !== 'EDITOR')) return ALBUM_ROW_WORDS[ask].meta;
  return formatPhotosAddedCount(getPhotosAddedCount(trip)) ?? ALBUM_ROW_WORDS[ask].meta;
};

interface NeedsYouProps {
  trip: TripSpace;
  currentUserId: string;
  /** Opens one of the trip's tabs (the checklist, or Expenses where the Dues summary sits). */
  onOpenTab: (tab: 'checklist' | 'expenses' | 'members' | 'overview') => void;
  onOpenToDo: (itemId: string) => void;
  onAddIdea: () => void;
  onOpenDay: (dayIndex: number) => void;
  onOpenTravel: (options?: {
    direction?: 'THERE' | 'HOME';
    isAsked?: boolean;
  }) => void;
}

type TickableRow = Pick<ToDoRow, 'item' | 'isPrivate'>;

interface NeedsYouRowProps {
  icon?: LucideIcon;
  checkbox?: ReactNode;
  title: string;
  meta: ReactNode;
  isMuted?: boolean;
  hasChevron?: boolean;
  onOpen: () => void;
}

function NeedsYouRow({
  icon: Icon,
  checkbox,
  title,
  meta,
  isMuted = false,
  hasChevron = true,
  onOpen,
}: NeedsYouRowProps) {
  return (
    <li className='flex min-h-16 items-center gap-3'>
      {checkbox && (
        <span className='flex h-10 w-10 shrink-0 items-center justify-center'>
          {checkbox}
        </span>
      )}
      <Button
        type='button'
        variant='tertiary'
        onClick={onOpen}
        className='min-h-16 min-w-0 flex-1 justify-start gap-3 px-0! py-2 text-left'
      >
        {Icon && (
          <span
            className='bg-secondary text-secondary-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl'
            aria-hidden='true'
          >
            <Icon className='h-5 w-5' />
          </span>
        )}
        <span className='min-w-0 flex-1'>
          <span
            className={join(
              'line-clamp-2 text-sm font-medium',
              isMuted && 'text-muted-foreground',
            )}
          >
            {title}
          </span>
          <span className='text-muted-foreground line-clamp-2 text-xs break-words'>
            {meta}
          </span>
        </span>
        {hasChevron && (
          <ChevronRight
            className='text-muted-foreground h-4 w-4 shrink-0'
            aria-hidden='true'
          />
        )}
      </Button>
    </li>
  );
}

function NeedsYou({
  trip,
  currentUserId,
  onOpenTab,
  onOpenToDo,
  onAddIdea,
  onOpenDay,
  onOpenTravel,
}: NeedsYouProps) {
  const now = useNow();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const data = useAppSelector((state) =>
    selectNeedsYou(state, currentUserId, trip.id, toMinute(now)),
  );
  const waiting = useAppSelector((state) =>
    selectWaitingOn(state, currentUserId, trip.id, now),
  );
  const headsUpBase = useHeadsUpBase(trip, currentUserId, now);
  const inHeadsUp = new Set(
    buildHeadsUp({ ...headsUpBase, now, hours: [], route: null }).flatMap(
      (line) => line.todoId ?? [],
    ),
  );
  const closeDays = useAppSelector(selectExpenseCloseDays);
  const optionVotes = useAppSelector((state) =>
    selectOptionVotesWaiting(state, trip, currentUserId, toMinute(now)),
  );
  const [optionsEventId, setOptionsEventId] = useState<string | null>(null);
  const optionsEvent = useAppSelector((state) =>
    optionsEventId === null
      ? null
      : (state.waypoint.events.items.find(
          (event) => event.id === optionsEventId,
        ) ?? null),
  );
  const hasTripSoFar = useAppSelector(
    (state) =>
      trip.planningStartedAt !== null ||
      selectTripSoFar(state, trip.id) !== null,
  );
  const memberIds = Object.keys(trip.members);
  const memberMap =
    useUserInfo([...memberIds, ...(waiting?.requestUids ?? [])])?.map ?? {};
  const payerMembers = usePayerMembers(memberIds, currentUserId);
  const travel = useTravelAsk(trip, currentUserId);
  const packing = usePackingSuggestions(trip, currentUserId);
  const welcome = useWelcome(trip, currentUserId, travel);
  const [leftIds, setLeftIds] = useLocalStorageState<string[]>(
    `waypoint:${currentUserId}:closeOutLeft:${trip.id}`,
    NO_LEFT_IDS,
    parseLeftIds,
  );
  const [openAnnouncementId, setOpenAnnouncementId] = useState<string | null>(
    null,
  );
  const [isSeeAllOpen, setIsSeeAllOpen] = useState(false);
  const [isSettleOpen, setIsSettleOpen] = useState(false);
  const [isWaitingOpen, setIsWaitingOpen] = useState(false);
  const [isAlbumOpen, setIsAlbumOpen] = useState(false);
  const albumAsk = getAlbumAsk(trip, currentUserId, now);
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [isWalletOfferClosed, setIsWalletOfferClosed] = useState(false);
  const isWalletGateOpen = useIsGateOpen('waypoint', 'wallet-card');
  const isWalletOfferOpen = useAppSelector((state) => {
    const { tripId, loaded, prefs } = state.waypoint.tripPrefs;
    return (
      loaded &&
      tripId === trip.id &&
      (prefs?.walletCardAddedAt ?? null) === null &&
      (prefs?.walletOfferClosedAt ?? null) === null
    );
  });
  const walletDayIndex = toTripDayTime(trip, now).dayIndex;
  const hasWalletOffer =
    isWalletGateOpen &&
    getDeviceWallet() !== null &&
    isWalletOfferOpen &&
    !isWalletOfferClosed &&
    !trip.isArchived &&
    walletDayIndex >= -WALLET_OFFER_LEAD_DAYS &&
    walletDayIndex < getDayCount(trip.startDate, trip.endDate);

  const closeWallet = () => {
    setIsWalletOfferClosed(true);
    setIsWalletOpen(false);
    void dispatch(closeWalletOffer({ uid: currentUserId, tripId: trip.id }))
      .unwrap()
      .catch((error) => {
        setIsWalletOfferClosed(false);
        addToast({
          title: 'Unable to put that away',
          description: getErrorMessage(error, 'Please try again.'),
          type: 'error',
        });
      });
  };

  const nameOf = (uid: string) =>
    memberMap[uid]?.displayName?.trim() || 'Trip member';
  const firstNameOf = (uid: string, fallback?: string) =>
    getMemberFirstName(memberMap[uid]?.displayName, fallback);
  const canEditExisting = canEditExistingItem(trip, currentUserId);
  const mayToggle = ({ item, isPrivate }: TickableRow) =>
    isPrivate || canEditExisting || item.assignedToUids.includes(currentUserId);

  const setDone = (row: TickableRow, isCompleted: boolean) =>
    dispatch(
      toggleChecklistItem({
        tripId: trip.id,
        itemId: row.item.id,
        uid: currentUserId,
        isCompleted,
        isPrivate: row.isPrivate,
      }),
    ).unwrap();

  const handleTick = (row: TickableRow, isCompleted: boolean) => {
    void setDone(row, isCompleted)
      .then(() => {
        if (!isCompleted) {
          return;
        }
        addToast({
          title: 'Done',
          description: row.item.title,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () =>
              void setDone(row, false).catch((error) =>
                addToast({
                  title: 'Unable to undo that',
                  description: getErrorMessage(error, 'Please try again.'),
                  type: 'error',
                }),
              ),
          },
        });
      })
      .catch((error) =>
        addToast({
          title: 'Unable to update this to-do',
          description: getErrorMessage(error, 'Please try again.'),
          type: 'error',
        }),
      );
  };

  const getToDoMeta = (row: ToDoRow) => {
    const who = getWhoLabel(row.item, currentUserId, row.isPrivate, (uid) =>
      getShortName(memberMap[uid]?.displayName),
    );
    const due = getDueInfo(trip.startDate, row.item.completeByDayIndex, now);
    const when =
      row.eventLine?.label ??
      (row.eventTitle !== null
        ? `Before ${row.eventTitle}`
        : (due?.label ?? null));
    return (
      <>
        {who}
        {when !== null && (
          <>
            {' · '}
            <span
              className={join(
                (row.eventLine
                  ? row.eventLine.isUrgent
                  : row.eventTitle === null && due?.isOverdue) &&
                  'dark:text-warning text-amber-800',
              )}
            >
              {when}
            </span>
          </>
        )}
      </>
    );
  };

  const openAnnouncement =
    data.announcements.find(
      (announcement) => announcement.id === openAnnouncementId,
    ) ?? null;
  const packingRow = selectPackingRow(
    data.packing.map(({ item }) => item),
    packing.openIdeaCount,
  );
  const missingLeg = travel.isNeverAsk ? null : (travel.missing[0] ?? null);
  const notSureLeg = travel.isNeverAsk ? null : (travel.notSure[0] ?? null);
  const travelLeg = missingLeg ?? notSureLeg;
  const travelRow =
    travelLeg === null
      ? null
      : {
          direction:
            travelLeg === 'arrival' ? ('THERE' as const) : ('HOME' as const),
          title:
            missingLeg === null
              ? `Not sure yet how you’re getting ${travelLeg === 'arrival' ? 'there' : 'home'}`
              : travelLeg === 'arrival'
                ? 'How are you getting there?'
                : 'How are you getting home?',
          meta:
            missingLeg === null
              ? 'Tell the group when you know'
              : travelLeg === 'arrival'
                ? 'Add it so the group knows when you land'
                : 'Add your trip home',
        };

  const fromSheet = (open: () => void) => () => {
    setIsSeeAllOpen(false);
    open();
  };

  const forYou: ReactNode[] = [
    ...data.announcements.map((announcement) => (
      <NeedsYouRow
        key={`announcement-${announcement.id}`}
        icon={Megaphone}
        title={announcement.title}
        meta={announcement.body.split('\n')[0] || undefined}
        onOpen={fromSheet(() => setOpenAnnouncementId(announcement.id))}
      />
    )),
    ...data.dueBeforeEvent
      .filter((row) => !inHeadsUp.has(row.item.id))
      .map((row) => (
        <NeedsYouRow
          key={`due-before-event-${row.item.id}`}
          checkbox={
            <AppCheckbox
              checked={false}
              disabled={!mayToggle(row)}
              aria-label={`Mark ${row.item.title} done`}
              onCheckedChange={(checked) => handleTick(row, checked)}
            />
          }
          title={row.item.title}
          meta={getToDoMeta({
            item: row.item,
            isPrivate: false,
            eventTitle: row.eventDue.event.title,
            eventLine: { label: row.eventDue.label, isUrgent: row.isUrgent },
          })}
          hasChevron={false}
          onOpen={fromSheet(() => onOpenToDo(row.item.id))}
        />
      )),
    ...(travelRow === null || welcome?.isTravelOpen
      ? []
      : [
          <NeedsYouRow
            key='travel'
            icon={PlaneTakeoff}
            title={travelRow.title}
            meta={travelRow.meta}
            isMuted={missingLeg === null || travel.isDismissed}
            onOpen={fromSheet(() =>
              onOpenTravel({ direction: travelRow.direction, isAsked: true }),
            )}
          />,
        ]),
    ...(albumAsk === null
      ? []
      : [
          <NeedsYouRow
            key='album'
            icon={Images}
            title={ALBUM_ROW_WORDS[albumAsk].title}
            meta={getAlbumMeta(albumAsk, trip, currentUserId)}
            onOpen={fromSheet(() => setIsAlbumOpen(true))}
          />,
        ]),
    ...data.todos.map((row) => (
      <NeedsYouRow
        key={`todo-${row.item.id}`}
        checkbox={
          <AppCheckbox
            checked={false}
            disabled={!mayToggle(row)}
            aria-label={`Mark ${row.item.title} done`}
            onCheckedChange={(checked) => handleTick(row, checked)}
          />
        }
        title={row.item.title}
        meta={getToDoMeta(row)}
        hasChevron={false}
        onOpen={fromSheet(() => onOpenToDo(row.item.id))}
      />
    )),
    ...(packingRow === null
      ? []
      : [
          <NeedsYouRow
            key='packing'
            icon={Luggage}
            title={packingRow.title}
            meta={packingRow.meta}
            onOpen={fromSheet(() => packing.setIsOpen(true))}
          />,
        ]),
    ...optionVotes.map(({ event, count }) => (
      <NeedsYouRow
        key={`options-${event.id}`}
        icon={ThumbsUp}
        title={`Other options for ${event.title}`}
        meta={`${count + (event.isPlaceholder === true ? 0 : 1)} choices to vote on`}
        onOpen={fromSheet(() => setOptionsEventId(event.id))}
      />
    )),
    ...(hasWalletOffer
      ? [
          <NeedsYouRow
            key='wallet'
            icon={WalletCards}
            title='Put this trip on your lock screen'
            meta='Add to Wallet'
            onOpen={fromSheet(() => setIsWalletOpen(true))}
          />,
        ]
      : []),
  ];

  const left = new Set(leftIds);
  const askedShared = (data.closeOut?.shared ?? []).filter(
    (expense) => !left.has(expense.id),
  );
  const askedPersonal = (data.closeOut?.personal ?? []).filter(
    (expense) => !left.has(expense.id),
  );
  const closeOutTitles = [...askedShared, ...askedPersonal].map(
    (expense) => expense.title,
  );
  const closeOutCount = closeOutTitles.length;
  const owedNames = (data.owedToYou?.fromUids ?? []).map((uid) =>
    firstNameOf(uid),
  );
  const shownPay = data.pay.slice(0, PAY_SHOWN);

  const getPayMeta = ({ titles }: PayRow) =>
    titles.length === 0
      ? 'See what’s left on Expenses'
      : titles.length === 1
        ? titles[0]
        : `${titles[0]} and ${titles.length - 1} more`;

  const money: ReactNode[] = [
    ...shownPay.map((row) => (
      <NeedsYouRow
        key={`pay-${row.creditorUid}`}
        icon={Wallet}
        title={`Pay ${firstNameOf(row.creditorUid)} ${formatMoney(row.amount)}`}
        meta={getPayMeta(row)}
        onOpen={() => onOpenTab('expenses')}
      />
    )),
    ...(data.owedToYou === null
      ? []
      : [
          <NeedsYouRow
            key='owed'
            icon={Wallet}
            title={`Owed to you · ${formatMoney(data.owedToYou.total)}`}
            meta={`From ${owedNames.length <= 3 ? joinNames(owedNames) : `${owedNames.length} people`}`}
            onOpen={() => onOpenTab('expenses')}
          />,
        ]),
    ...(closeOutCount === 0
      ? []
      : [
          <NeedsYouRow
            key='close-out'
            icon={Ticket}
            title={
              closeOutCount === 1
                ? `What did ${closeOutTitles[0]} cost?`
                : `What did ${closeOutCount} expenses cost?`
            }
            meta={
              closeOutCount <= 2
                ? closeOutTitles.join(', ')
                : `${closeOutTitles[0]} and ${closeOutCount - 1} more`
            }
            onOpen={() => setIsSettleOpen(true)}
          />,
        ]),
  ];
  const morePay = data.pay.length - shownPay.length;

  const isLongTrip = trip.endDate - trip.startDate >= 7 * 86_400_000;
  const weekdayOf = (dayIndex: number) =>
    new Intl.DateTimeFormat(
      undefined,
      isLongTrip
        ? { month: 'short', day: 'numeric', timeZone: 'UTC' }
        : { weekday: 'short', timeZone: 'UTC' },
    ).format(trip.startDate + dayIndex * 86_400_000);
  const requestNames = (waiting?.requestUids ?? []).map((uid) =>
    firstNameOf(uid, 'Someone'),
  );
  const emptyDays = hasTripSoFar ? [] : (waiting?.emptyDays ?? []);
  const waitingPeople = waiting?.people ?? [];
  const toDecide = waiting?.toDecide ?? [];
  const toDecideNames = toDecide.map((event) =>
    [
      event.title,
      weekdayOf(event.dayIndex ?? 0),
      event.partOfDay === null
        ? null
        : TIME_BLOCK_LABELS[event.partOfDay].toLowerCase(),
    ]
      .filter(Boolean)
      .join(' '),
  );
  const waitingNames = waitingPeople.map(({ uid }) => firstNameOf(uid));
  const getWaitingSummary = ({ legs, todos }: (typeof waitingPeople)[number]) =>
    [
      ...legs.map((leg) => (leg === 'THERE' ? 'Way there' : 'Way home')),
      ...(todos.length === 0
        ? []
        : [`${todos.length} to-do${todos.length === 1 ? '' : 's'}`]),
    ].join(', ');

  const waitingRows: ReactNode[] = [
    ...(requestNames.length === 0
      ? []
      : [
          <NeedsYouRow
            key='requests'
            icon={UserPlus}
            title={
              requestNames.length === 1
                ? `${requestNames[0]} wants to join`
                : `${requestNames.length} people want to join`
            }
            meta='Let them in or not'
            onOpen={() => onOpenTab('members')}
          />,
        ]),
    ...(emptyDays.length === 0
      ? []
      : [
          <NeedsYouRow
            key='empty-days'
            icon={CalendarX}
            title={
              emptyDays.length <= 3
                ? `${joinNames(emptyDays.map(weekdayOf))} ${emptyDays.length === 1 ? 'has' : 'have'} nothing planned`
                : `${emptyDays.length} days have nothing planned`
            }
            meta='Open the timeline'
            onOpen={() => onOpenTab('overview')}
          />,
        ]),
    ...(toDecide.length === 0
      ? []
      : [
          <NeedsYouRow
            key='to-decide'
            icon={CircleDashed}
            title={`${toDecide.length} still to decide`}
            meta={
              toDecideNames.length <= 2
                ? joinNames(toDecideNames)
                : `${toDecideNames.slice(0, 2).join(', ')} and ${toDecideNames.length - 2} more`
            }
            onOpen={() => onOpenDay(toDecide[0].dayIndex ?? 0)}
          />,
        ]),
    ...(waitingPeople.length === 0
      ? []
      : [
          <NeedsYouRow
            key='people'
            icon={Users}
            title={
              waitingPeople.length === 1
                ? `${waitingNames[0]} has things left`
                : `${waitingPeople.length} people have things left`
            }
            meta={
              waitingPeople.length === 1
                ? getWaitingSummary(waitingPeople[0])
                : waitingNames.length <= 2
                  ? joinNames(waitingNames)
                  : `${waitingNames.slice(0, 2).join(', ')} and ${waitingNames.length - 2} more`
            }
            onOpen={() => setIsWaitingOpen(true)}
          />,
        ]),
  ];

  const seeAll = (count: number, onOpen: () => void) => (
    <Button
      type='button'
      variant='tertiary'
      size='sm'
      className='ml-[52px] h-10 px-0! text-sm'
      onClick={onOpen}
    >
      See all {count}
    </Button>
  );

  const batches = sortIntoBatches(askedShared, askedPersonal);
  const closeSettle = () => setIsSettleOpen(false);
  const daysToStart = -getLocalDayIndex(trip.startDate, now);
  const isBeforeTrip = daysToStart > 0;
  const isEmpty =
    forYou.length === 0 &&
    money.length === 0 &&
    morePay <= 0 &&
    waitingRows.length === 0;

  const welcomeBlock = welcome && (
    <WelcomeBlock
      tripId={trip.id}
      currentUserId={currentUserId}
      steps={welcome.steps}
      doneCount={welcome.doneCount}
      isAllDone={welcome.isAllDone}
      onClose={welcome.close}
      onStart={(key) => (key === 'travel' ? onOpenTravel() : onAddIdea())}
    />
  );

  const overlays = (
    <>
      <AnnouncementSheet
        announcement={openAnnouncement}
        authorName={openAnnouncement ? nameOf(openAnnouncement.createdBy) : ''}
        onClose={() => setOpenAnnouncementId(null)}
        onDismiss={(announcement) => {
          setOpenAnnouncementId(null);
          void dispatch(
            dismissAnnouncement({
              uid: currentUserId,
              trip,
              announcementId: announcement.id,
            }),
          )
            .unwrap()
            .catch((error) =>
              addToast({
                title: 'Unable to dismiss this announcement',
                description: getErrorMessage(error, 'Please try again.'),
                type: 'error',
              }),
            );
        }}
      />
      <PackingSuggestionsSheet
        packing={packing}
        title={packingRow?.title ?? 'Pack for the weather'}
        listed={data.packing.map((row) => ({
          id: row.item.id,
          title: row.item.title,
          who: getWhoLabel(row.item, currentUserId, row.isPrivate, (uid) =>
            getShortName(memberMap[uid]?.displayName),
          ),
          isDisabled: !mayToggle(row),
        }))}
        onToggleListed={(id, isCompleted) => {
          const row = data.packing.find((entry) => entry.item.id === id);
          if (row) {
            handleTick(row, isCompleted);
          }
        }}
      />
      <DetailSheet
        isOpen={isSeeAllOpen}
        onClose={() => setIsSeeAllOpen(false)}
        title='For you'
      >
        <ul className='divide-border divide-y'>
          {forYou}
          <NeedsYouRow
            icon={ListChecks}
            title='See the checklist'
            meta='Every to-do, yours and the group’s'
            onOpen={() =>
              afterBackLayersClose(() => {
                setIsSeeAllOpen(false);
                onOpenTab('checklist');
              })
            }
          />
        </ul>
      </DetailSheet>
      <AlbumSheet
        trip={trip}
        currentUserId={currentUserId}
        isOpen={isAlbumOpen}
        onClose={() => setIsAlbumOpen(false)}
      />
      {isWalletOpen && (
        <AddToWallet
          tripId={trip.id}
          onNotNow={hasWalletOffer ? closeWallet : undefined}
          onClose={() => setIsWalletOpen(false)}
        />
      )}
      {optionsEvent && (
        <OtherOptionsSheet
          trip={trip}
          event={optionsEvent}
          currentUserId={currentUserId}
          onClose={() => setOptionsEventId(null)}
        />
      )}
      <WaitingOnSheet
        isOpen={isWaitingOpen}
        onClose={() => setIsWaitingOpen(false)}
        trip={trip}
        currentUserId={currentUserId}
        people={waitingPeople}
        now={now}
      />
      {isSettleOpen && (
        <SettleClosedSubview
          trip={trip}
          currentUserId={currentUserId}
          currency='USD'
          memberIds={memberIds}
          members={payerMembers}
          exact={batches.exact}
          estimates={batches.estimates}
          yours={batches.yours}
          canAnswerShared={hasTripRole(trip, currentUserId, [
            'ADMIN',
            'EDITOR',
          ])}
          getLinkedDay={(id) => closeDays.get(id) ?? null}
          onClose={closeSettle}
          onLeaveRest={(ids) => {
            setLeftIds((current) => Array.from(new Set([...current, ...ids])));
            closeSettle();
          }}
        />
      )}
    </>
  );

  if (!data.isLoaded) {
    return overlays;
  }

  if (isEmpty) {
    return (
      <>
        {welcomeBlock}
        {isBeforeTrip && !welcome && (
          <section className='space-y-1'>
            <SectionHeader title='Needs you' />
            <p className='font-medium'>You&apos;re all set</p>
            {!trip.areDatesTentative && (
              <p className='text-muted-foreground text-sm'>
                {daysToStart === 1
                  ? 'Trip starts tomorrow'
                  : `Trip starts in ${daysToStart} days`}
              </p>
            )}
          </section>
        )}
        {overlays}
      </>
    );
  }

  return (
    <>
      <div className='space-y-6'>
        {welcomeBlock}
        {forYou.length > 0 && (
          <section className='space-y-1'>
            <SectionHeader title='For you' />
            <ul className='divide-border divide-y'>
              {forYou.slice(0, FOR_YOU_SHOWN)}
            </ul>
            {forYou.length > FOR_YOU_SHOWN &&
              seeAll(forYou.length, () => setIsSeeAllOpen(true))}
          </section>
        )}
        {(money.length > 0 || morePay > 0) && (
          <section className='space-y-1'>
            <SectionHeader title='Money' />
            <ul className='divide-border divide-y'>{money}</ul>
            {morePay > 0 &&
              seeAll(data.pay.length, () => onOpenTab('expenses'))}
          </section>
        )}
        {waitingRows.length > 0 && (
          <section className='space-y-1'>
            <SectionHeader title='Waiting on' />
            <ul className='divide-border divide-y'>{waitingRows}</ul>
          </section>
        )}
      </div>
      {overlays}
    </>
  );
}

interface AnnouncementSheetProps {
  announcement: Announcement | null;
  authorName: string;
  onClose: () => void;
  onDismiss: (announcement: Announcement) => void;
}

function AnnouncementSheet({
  announcement,
  authorName,
  onClose,
  onDismiss,
}: AnnouncementSheetProps) {
  return (
    <DetailSheet
      isOpen={announcement !== null}
      onClose={onClose}
      title={announcement?.title ?? 'Announcement'}
      footer={
        announcement && (
          <Button
            type='button'
            size='lg'
            className='w-full'
            onClick={() => onDismiss(announcement)}
          >
            Dismiss
          </Button>
        )
      }
    >
      {announcement && (
        <div className='space-y-2'>
          <p className='text-muted-foreground text-xs'>
            {ANNOUNCEMENT_SEVERITY_LABELS[announcement.severity]}
          </p>
          {announcement.body && (
            <p className='text-sm whitespace-pre-line'>{announcement.body}</p>
          )}
          <p className='text-muted-foreground text-right text-xs'>
            - {authorName}
          </p>
        </div>
      )}
    </DetailSheet>
  );
}

export default NeedsYou;
