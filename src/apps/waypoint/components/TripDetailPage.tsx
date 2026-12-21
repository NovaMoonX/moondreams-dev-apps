import Drawer from '@/components/Drawer';
import FallbackImage from '@/components/FallbackImage';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useStore } from 'react-redux';
import { useSearchParams } from 'react-router-dom';

import {
  Badge,
  Button,
  DropdownMenuFactories,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronLeft } from '@moondreamsdev/dreamer-ui/symbols';
import {
  Archive,
  ArchiveRestore,
  Calendar,
  CalendarCheck,
  ClipboardCopy,
  Globe,
  History as HistoryIcon,
  Printer,
  Image,
  Keyboard,
  Link,
  Megaphone,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plane,
  Users,
  Utensils,
  Trash2,
  Settings2,
  WalletCards,
} from 'lucide-react';

import AppToggle from '@/components/AppToggle';
import DetailSheet from '@/components/DetailSheet';
import DropdownMenu from '@/components/DropdownMenu';
import {
  isHistoryStep,
  markHistoryStep,
  useSheetHistory,
} from '@/hooks/useBackHistory';
import { useLocalStoragePreference } from '@/hooks/useLocalStoragePreference';
import { usePageHistory } from '@/hooks/useBackHistory';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useWaitUntilShown } from '@/hooks/useWaitUntilShown';
import { useAppDispatch, useAppSelector, type RootState } from '@/store';
import { selectOpenDueBeforeEvent } from '@apps/waypoint/store/dueBeforeEventSelectors';
import { countOverdue } from '@apps/waypoint/utils/eventTodoBlock';
import EditTripMealsModal from '@apps/waypoint/components/EditTripMealsModal';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useNow } from '@/hooks/useNow';
import { waitUntil } from '@/utils/waitUntil';
import { useUserInfo } from '@/hooks/useUserInfo';
import { copyToClipboard } from '@/utils/clipboardUtils';
import { getCityLabel } from '@/lib/cities/cityApi';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { deferAction, useIsDeferred } from '@/lib/undo/deferredUndo';
import { formatDateUTC } from '@/utils/formatUtils';
import { formatTimezoneLabel } from '@/utils/timezoneUtils';
import { getErrorMessage } from '@/utils/errorUtils';

import AnnouncementFormModal from '@apps/waypoint/components/AnnouncementFormModal';
import ChecklistOverview from '@apps/waypoint/components/ChecklistOverview';
import ChecklistScreen from '@apps/waypoint/components/ChecklistScreen';
import ChecklistSection from '@apps/waypoint/components/ChecklistSection';
import EditTripCoverModal from '@apps/waypoint/components/EditTripCoverModal';
import EditTripDatesModal from '@apps/waypoint/components/EditTripDatesModal';
import EditTripCityModal from '@apps/waypoint/components/EditTripCityModal';
import EditTripTitleModal from '@apps/waypoint/components/EditTripTitleModal';
import TripSettings from '@apps/waypoint/components/TripSettings';
import ExpensesSection from '@apps/waypoint/components/ExpensesSection';
import IdeaFormModal, {
  type IdeaFormFields,
} from '@apps/waypoint/components/IdeaFormModal';
import IdeasOverview from '@apps/waypoint/components/IdeasOverview';
import IdeasSection from '@apps/waypoint/components/IdeasSection';
import IdeasWaitingBlock from '@apps/waypoint/components/IdeasWaitingBlock';
import HistoryScreen from '@apps/waypoint/components/HistoryScreen';
import AddToWallet from '@apps/waypoint/components/AddToWallet';
import PrintPlanScreen from '@apps/waypoint/components/PrintPlanScreen';
import MembersScreen from '@apps/waypoint/components/MembersScreen';
import MembersSection from '@apps/waypoint/components/MembersSection';
import NotificationsIndicator from '@apps/waypoint/components/NotificationsIndicator';
import NowPill from '@apps/waypoint/components/NowPill';
import OverviewSection from '@apps/waypoint/components/OverviewSection';
import PackingSuggestionsEntry from '@apps/waypoint/components/PackingSuggestionsEntry';
import SharedAlbumSection from '@apps/waypoint/components/SharedAlbumSection';
import StickyAppBar from '@/components/StickyAppBar';
import RelatedFlowProvider from '@apps/waypoint/components/RelatedFlowProvider';
import Subview from '@/components/Subview';
import StaysSection from '@apps/waypoint/components/StaysSection';
import { BetweenBookingSheet } from '@apps/waypoint/components/BetweenTravelFlow';
import TimelineSection from '@apps/waypoint/components/TimelineSection';
import NeedsYou from '@apps/waypoint/components/NeedsYou';
import TravelInfoFlow from '@apps/waypoint/components/TravelInfoFlow';
import TravelPrompts from '@apps/waypoint/components/TravelPrompts';
import TripBottomNav from '@apps/waypoint/components/TripBottomNav';
import StaysEntry from '@apps/waypoint/components/StaysEntry';
import RentalsSection from '@apps/waypoint/components/RentalsSection';
import RentalsEntry from '@apps/waypoint/components/RentalsEntry';
import TripEntryPoints from '@apps/waypoint/components/TripEntryPoints';
import TripSoFar from '@apps/waypoint/components/TripSoFar';
import TripProgressBar from '@apps/waypoint/components/TripProgressBar';
import LiveDayMeta from '@apps/waypoint/components/LiveDayMeta';
import EveHeadsUp from '@apps/waypoint/components/EveHeadsUp';
import {
  IDEA_GROUP_LABELS,
  IDEA_TYPE_PLURAL_LABELS,
  OTHER_SHORTCUTS,
  TRIP_SECTION_TABS,
  TRIP_SUBVIEW_LABELS,
  TRIP_TAB_SHORTCUTS,
  type TripSectionTab,
} from '@apps/waypoint/constants';
import { createAnnouncement } from '@apps/waypoint/store/actions/announcementActions';
import { createIdea } from '@apps/waypoint/store/actions/ideaActions';
import {
  deleteTrip,
  editTrip,
  setTripCity,
  setTripWatchedMeals,
  setTripArchived,
  setDatesTentative,
  type EditTripValues,
} from '@apps/waypoint/store/actions/tripActions';
import {
  getTripStatus,
  selectIsTripDataLoaded,
  selectSortedIdeas,
  selectSortedRentals,
  selectSortedStays,
} from '@apps/waypoint/store/selectors';
import type {
  ChecklistPick,
  IdeaType,
  MealType,
  TimelineEvent,
  TripCity,
  TripSpace,
} from '@apps/waypoint/types';
import {
  canStopPlanning,
  countPlanned,
  getTripPhase,
} from '@apps/waypoint/utils/tripPhase';
import StartPlanningSubview from '@apps/waypoint/components/StartPlanningSubview';
import {
  startPlanning,
  stopPlanning,
  type StagedPlacement,
} from '@apps/waypoint/store/actions/tripActions';
import {
  isIdeaOnItinerary,
  selectLiveItineraryIds,
} from '@apps/waypoint/store/selectors';
import {
  canAddIdea,
  hasTripRole,
  hasTripStarted,
  isTripAdmin,
} from '@apps/waypoint/utils/roleGuards';
import { useShownTravelInfos } from '@apps/waypoint/hooks/useShownTravelInfos';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import {
  buildTimelineMarkdown,
  buildTripMarkdown,
} from '@apps/waypoint/utils/itineraryMarkdown';
import { isRelativeTrip, toTripDayTime } from '@apps/waypoint/utils/tripTime';
import { getDeviceWallet } from '@apps/waypoint/utils/walletDevice';

const { option, custom } = DropdownMenuFactories;

let latestMemberNames: Record<string, string> = {};

interface TripDetailPageProps {
  trip: TripSpace;
  events: TimelineEvent[];
  currentUserId: string;
  onBack: () => void;
}

type EditingField = 'title' | 'dates' | 'city' | 'meals' | 'cover' | null;

const DAY_SECTION_SELECTOR = '[data-day-section]';
const DAY_SCROLL_OFFSET_PX = 96;

const DAY_MS = 86_400_000;

const SUBVIEW_STEP = 'waypointSubviewStep';

function TripDetailPage({
  trip,
  events,
  currentUserId,
  onBack,
}: TripDetailPageProps) {
  const now = useNow();
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const hasOwnEmoji = useWaypointOwnEmoji();
  const { confirm } = useActionModal();
  const store = useStore<RootState>();
  const memberIds = useMemo(() => Object.keys(trip.members), [trip.members]);
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const [searchParams, setSearchParams] = useSearchParams();
  const isActive = getTripStatus(trip, now) === 'ACTIVE';
  const showProgress = getTripStatus(trip, now) !== 'UPCOMING';
  const isValidSectionTab = (value: string | null): value is TripSectionTab =>
    value !== null && TRIP_SECTION_TABS.includes(value as TripSectionTab);
  const tabParam = searchParams.get('tab');
  // Only a tab the person chose (or the URL names) is stored; otherwise phones land on Overview
  // and wider screens open an inactive trip on Timeline. Deriving the default keeps it right
  // when the window is resized.
  const [selectedTab, setSelectedTab] = useState<string | null>(() =>
    isValidSectionTab(tabParam) ? tabParam : null,
  );
  const sectionTab =
    selectedTab ?? (isActive || isSmallScreen ? '' : 'overview');

  const hasAppNav = isSmallScreen;

  const showHeaderExtras = !hasAppNav || sectionTab === '';
  const isNestedScreen = hasAppNav && sectionTab !== '';
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const isWalletCardOpen = useIsGateOpen('waypoint', 'wallet-card');
  const startPlanningKey = `waypoint-start-planning:${trip.id}`;
  const stopPlanningKey = `waypoint-stop-planning:${trip.id}`;
  const isStartDeferred = useIsDeferred(startPlanningKey);
  const isStopDeferred = useIsDeferred(stopPlanningKey);
  const waitForTrip = useWaitUntilShown(trip);
  const [isStartPlanningOpen, setIsStartPlanningOpen] = useState(false);
  const overdueCount = useAppSelector((state) =>
    isEasierPlanning
      ? countOverdue(
          selectOpenDueBeforeEvent(state, currentUserId, trip.id, now).map(
            (row) => ({
              dayIndex: row.eventDue.event.dayIndex,
              dueAt: row.eventDue.dueAt,
            }),
          ),
          now,
        )
      : 0,
  );
  const getSubviewTitle = () => {
    if (!hasAppNav) return undefined;
    if (sectionTab === 'checklist' && isEasierPlanning) return 'Checklist';
    return TRIP_SUBVIEW_LABELS[sectionTab as TripSectionTab];
  };
  const subviewTitle = getSubviewTitle();
  const showOverviewHud = hasAppNav ? sectionTab === '' && isActive : true;
  const hasScrubber = isEasierPlanning && isActive && showOverviewHud;
  const [scrubberSlot, setScrubberSlot] = useState<HTMLDivElement | null>(null);

  // The new tab renders in a transition so the tap answers at once (the nav moves, the old tab
  // stays up) instead of the page freezing while a big tab builds.
  const [isTabPending, startTabTransition] = useTransition();
  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const navTab = isTabPending && pendingTab !== null ? pendingTab : sectionTab;

  const [checklistCategory, setChecklistCategory] =
    useState<ChecklistPick>('MINE');
  const [sentToDo, setSentToDo] = useState<{
    itemId: string;
    at: number;
  } | null>(() => {
    const itemId = searchParams.get('todo');
    return itemId && tabParam === 'checklist' ? { itemId, at: 0 } : null;
  });
  // Dropped so a reload or Back never reopens the sheet a push already opened.
  useEffect(() => {
    if (searchParams.has('todo')) {
      const next = new URLSearchParams(searchParams);
      next.delete('todo');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);
  const tabsAnchorRef = useRef<HTMLDivElement>(null);
  const [ideasOpenType, setIdeasOpenType] = useState<IdeaType | null>(null);
  const setSectionTab = (value: string) => {
    setSentToDo(null);
    if (value !== 'ideas') setIdeasOpenType(null);
    if (value === 'checklist') {
      setChecklistCategory('MINE');
    }
    setPendingTab(value);
    startTabTransition(() => setSelectedTab(value));
    if (hasAppNav) {
      window.scrollTo({ top: 0 });
    } else if (value !== '') {
      // Without the phone's separate screens, a tab opened from an overview card is far below it.
      window.requestAnimationFrame(() =>
        tabsAnchorRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        }),
      );
    }
    const nextSearchParams = new URLSearchParams(searchParams);
    if (isValidSectionTab(value)) {
      nextSearchParams.set('tab', value);
    } else {
      nextSearchParams.delete('tab');
    }
    setSearchParams(nextSearchParams, { replace: true });
  };
  const isSubviewOpen = subviewTitle !== undefined;
  useEffect(() => {
    if (isSubviewOpen) markHistoryStep(SUBVIEW_STEP);
  }, [isSubviewOpen]);
  // Its own back control steps off the subview's entry, and the back step lands here again to close it.
  const closeSubview = () => {
    if (isHistoryStep(SUBVIEW_STEP)) {
      window.history.back();
      return;
    }
    setSectionTab('');
  };
  const [dayTab, setDayTab] = useState('all');
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [isUsingShortcuts, setIsUsingShortcuts] = useLocalStoragePreference(
    'waypoint:keyboardShortcuts',
    true,
  );

  const jumpToDay = (direction: 1 | -1) => {
    if (sectionTab !== 'overview') return;
    const tops = Array.from(
      document.querySelectorAll(DAY_SECTION_SELECTOR),
    ).map(
      (section) => section.getBoundingClientRect().top - DAY_SCROLL_OFFSET_PX,
    );
    const target =
      direction === 1
        ? tops.find((top) => top > 1)
        : tops.filter((top) => top < -1).pop();
    if (target === undefined) return;
    window.scrollTo({ top: window.scrollY + target, behavior: 'smooth' });
  };

  useKeyboardShortcuts(
    {
      ...Object.fromEntries(
        TRIP_TAB_SHORTCUTS.map(({ key, tab }) => [
          key,
          () => setSectionTab(tab),
        ]),
      ),
      j: () => jumpToDay(1),
      k: () => jumpToDay(-1),
      '?': () => setIsShortcutsOpen(true),
    },
    !isSmallScreen && isUsingShortcuts,
  );
  const [isAnnouncementFormOpen, setIsAnnouncementFormOpen] = useState(false);
  const [isSubmittingAnnouncement, setIsSubmittingAnnouncement] =
    useState(false);
  const [editingField, setEditingField] = useState<EditingField>(null);
  const [isTripSettingsOpen, setIsTripSettingsOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [travelFlow, setTravelFlow] = useState<{
    direction?: 'THERE' | 'HOME';
    travelInfoId?: string;
    isAsked?: boolean;
    forUid?: string;
  } | null>(null);
  const openTravelFlow = (options?: {
    direction?: 'THERE' | 'HOME';
    travelInfoId?: string;
    isAsked?: boolean;
  }) => {
    setIsMobileActionsOpen(false);
    setTravelFlow(options ?? {});
  };
  const travelInfos = useShownTravelInfos();
  const betweenBookingId =
    travelInfos.find(
      (info) =>
        info.id === travelFlow?.travelInfoId && info.direction === 'BETWEEN',
    )?.id ?? null;
  const openTravelById = (travelInfoId: string | null) =>
    openTravelFlow(travelInfoId === null ? undefined : { travelInfoId });
  const openTravelFor = (forUid: string, direction: 'THERE' | 'HOME') =>
    setTravelFlow({ forUid, direction });

  const [isPrintOpen, setIsPrintOpen] = useState(false);
  const [isWalletSheetOpen, setIsWalletSheetOpen] = useState(false);
  const [isSubmittingTripEdit, setIsSubmittingTripEdit] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const { dialogId, onDialogClose } = useSheetHistory(isMobileActionsOpen, () =>
    setIsMobileActionsOpen(false),
  );
  const [ideaFormType, setIdeaFormType] = useState<IdeaType | null>(null);
  const [isSubmittingIdea, setIsSubmittingIdea] = useState(false);

  const canEdit = hasTripRole(trip, currentUserId, ['ADMIN', 'EDITOR']);
  const canEditDates = canEdit && isRelativeTrip(trip);
  const isAdmin = isTripAdmin(trip, currentUserId);
  const canAddIdeas = canAddIdea(trip, currentUserId);
  const isIdeaBoardProminent = canAddIdeas && !hasTripStarted(trip, now);

  // The trip list -> trip detail transition is a query-param change, not a route change,
  // so the browser doesn't reset scroll position on its own — do it explicitly.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const sentCount = useRef(0);
  const openToDo = (itemId: string) => {
    setSectionTab('checklist');
    sentCount.current += 1;
    setSentToDo({ itemId, at: sentCount.current });
  };

  const handleViewDay = (dayIndex: number) => {
    setSectionTab('overview');
    setDayTab(String(dayIndex));
  };

  const scrollToFirstShown = (selector: string, framesLeft = 60) =>
    window.requestAnimationFrame(() => {
      const target = document.querySelector(selector);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      if (framesLeft > 0) scrollToFirstShown(selector, framesLeft - 1);
    });

  const handleOpenToDecide = (dayIndex: number) => {
    handleViewDay(dayIndex);
    scrollToFirstShown('[data-to-decide]');
  };

  const handlePostAnnouncement = async (
    fields: Omit<Parameters<typeof createAnnouncement>[0], 'uid' | 'trip'>,
  ) => {
    setIsSubmittingAnnouncement(true);
    try {
      await dispatch(
        createAnnouncement({ uid: currentUserId, trip, ...fields }),
      ).unwrap();
      setIsAnnouncementFormOpen(false);
    } catch (announcementError) {
      addToast({
        title: 'Unable to post this announcement',
        description: getErrorMessage(announcementError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSubmittingAnnouncement(false);
    }
  };

  const handlePostIdea = async (fields: IdeaFormFields) => {
    setIsSubmittingIdea(true);
    try {
      await dispatch(
        createIdea({ uid: currentUserId, trip, ...fields }),
      ).unwrap();
      const groupLabels = isEasierPlanning
        ? IDEA_GROUP_LABELS
        : IDEA_TYPE_PLURAL_LABELS;
      addToast({
        title:
          fields.ideaType === ideaFormType
            ? `Added ${fields.title}`
            : `Added to ${groupLabels[fields.ideaType]}`,
        type: 'success',
      });
      setIdeaFormType(null);
    } finally {
      setIsSubmittingIdea(false);
    }
  };

  const handleCopyTripLink = async () => {
    const copied = await copyToClipboard(
      `${window.location.origin}/waypoint?trip=${trip.id}`,
    );
    addToast(
      copied
        ? {
            title: 'Trip link copied',
            description: 'Anyone on this trip can use it to jump right in.',
          }
        : {
            title: 'Unable to copy the link',
            description: 'Please try again.',
            type: 'error',
          },
    );
  };

  const handleCopyTripMarkdown = async () => {
    setIsMobileActionsOpen(false);
    const state = store.getState();
    if (!selectIsTripDataLoaded(state, trip.id)) {
      addToast({
        title: 'Still loading this trip',
        description: 'Give it a moment, then copy again.',
      });
      return;
    }
    const markdown = buildTripMarkdown({
      trip,
      events,
      stays:
        state.waypoint.stays.tripId === trip.id ? selectSortedStays(state) : [],
      rentals:
        state.waypoint.rentals.tripId === trip.id
          ? selectSortedRentals(state)
          : [],
      checklist:
        state.waypoint.checklist.tripId === trip.id
          ? state.waypoint.checklist.items
          : [],
      ideas: selectSortedIdeas(state, trip.id),
      memberNames: latestMemberNames,
      withEmoji: hasOwnEmoji,
    });
    const copied = await copyToClipboard(markdown);
    addToast(
      copied
        ? {
            title: 'Trip copied',
            description:
              'Paste it anywhere as Markdown. It includes confirmation codes and notes.',
            type: 'success',
          }
        : {
            title: 'Unable to copy the trip',
            description: 'Your browser blocked copying on this page.',
            type: 'error',
          },
    );
  };

  const handleCopyTimelineMarkdown = async () => {
    const state = store.getState();
    if (!selectIsTripDataLoaded(state, trip.id)) {
      addToast({
        title: 'Still loading this trip',
        description: 'Give it a moment, then copy again.',
      });
      return;
    }
    const markdown = buildTimelineMarkdown({
      trip,
      events,
      stays: selectSortedStays(state),
      rentals: selectSortedRentals(state),
      memberNames: latestMemberNames,
      withEmoji: hasOwnEmoji,
    });
    const copied = await copyToClipboard(markdown);
    addToast(
      copied
        ? {
            title: 'Timeline copied',
            description:
              'Paste it anywhere as Markdown. It includes confirmation codes and notes.',
            type: 'success',
          }
        : {
            title: 'Unable to copy the timeline',
            description: 'Your browser blocked copying on this page.',
            type: 'error',
          },
    );
  };

  const handleEditTrip = async (values: EditTripValues) => {
    setIsSubmittingTripEdit(true);
    const before = store.getState().waypoint;
    const shiftDays = Math.round((values.startDate - trip.startDate) / DAY_MS);
    const isShifting = values.keepOriginalDates && shiftDays !== 0;
    try {
      await dispatch(editTrip({ uid: currentUserId, trip, values })).unwrap();
      if (isShifting)
        await waitUntil(() => {
          const { events: eventsState, stays: staysState } =
            store.getState().waypoint;
          const isEventShifted = (event: {
            id: string;
            dayIndex: number | null;
          }) => {
            const was = before.events.items.find(
              (item) => item.id === event.id,
            )?.dayIndex;
            return was == null || was - shiftDays === event.dayIndex;
          };
          const isStayShifted = (stay: {
            id: string;
            checkInDayIndex: number | null;
          }) => {
            const was = before.stays.items.find(
              (item) => item.id === stay.id,
            )?.checkInDayIndex;
            return was == null || was - shiftDays === stay.checkInDayIndex;
          };
          return (
            eventsState.items.every(isEventShifted) &&
            staysState.items.every(isStayShifted)
          );
        });
      setEditingField(null);
    } catch (editError) {
      addToast({
        title: 'Unable to update this trip',
        description: getErrorMessage(editError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSubmittingTripEdit(false);
    }
  };

  const handleSetCity = async (city: TripCity | null) => {
    setIsSubmittingTripEdit(true);
    try {
      await dispatch(setTripCity({ uid: currentUserId, trip, city })).unwrap();
      setEditingField(null);
    } finally {
      setIsSubmittingTripEdit(false);
    }
  };

  const handleSetWatchedMeals = async (watchedMeals: MealType[]) => {
    setIsSubmittingTripEdit(true);
    try {
      await dispatch(
        setTripWatchedMeals({ uid: currentUserId, trip, watchedMeals }),
      ).unwrap();
      setEditingField(null);
    } finally {
      setIsSubmittingTripEdit(false);
    }
  };

  const saveWatchedMealsNow = (watchedMeals: MealType[]) =>
    dispatch(
      setTripWatchedMeals({ uid: currentUserId, trip, watchedMeals }),
    ).unwrap();

  const handleToggleArchived = async () => {
    setIsMobileActionsOpen(false);
    if (!trip.isArchived) {
      const confirmed = await confirm({
        title: 'Archive trip',
        message:
          'Archive this trip? It will stay available under Show archived and can be restored later.',
      });
      if (!confirmed) {
        return;
      }
    }

    try {
      await dispatch(
        setTripArchived({
          uid: currentUserId,
          trip,
          isArchived: !trip.isArchived,
        }),
      ).unwrap();
    } catch (archiveError) {
      addToast({
        title: 'Unable to update this trip',
        description: getErrorMessage(archiveError, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const handleDeleteTrip = async () => {
    setIsMobileActionsOpen(false);
    if (isDeleting) return;
    const confirmed = await confirm({
      title: 'Delete trip',
      message: `Delete "${trip.title}"? This removes it for everyone and cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    try {
      await dispatch(deleteTrip({ uid: currentUserId, trip })).unwrap();
      onBack();
    } catch (deleteError) {
      setIsDeleting(false);
      addToast({
        title: 'Unable to delete this trip',
        description: getErrorMessage(deleteError, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const saveDatesTentative = async (areDatesTentative: boolean) => {
    await dispatch(setDatesTentative({ trip, areDatesTentative })).unwrap();
  };

  const handleDatesAreSet = async () => {
    try {
      await dispatch(
        setDatesTentative({ trip, areDatesTentative: false }),
      ).unwrap();
      addToast({
        title: 'Dates are set',
        description: 'The trip no longer says "dates not final".',
        type: 'success',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () =>
            void dispatch(setDatesTentative({ trip, areDatesTentative: true })),
        },
      });
    } catch (setError) {
      addToast({
        title: "Couldn't save that",
        description: getErrorMessage(setError, 'Please try again.'),
        type: 'error',
      });
    }
  };

  const titleActionItem = canEdit
    ? option({
        label: 'Change title',
        value: 'title',
        icon: <Pencil className='h-4 w-4' />,
        onClick: () => {
          setEditingField('title');
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const datesActionItem = canEditDates
    ? option({
        label: 'Dates & time zone',
        value: 'dates',
        icon: <Calendar className='h-4 w-4' />,
        onClick: () => {
          setEditingField('dates');
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const datesAreSetActionItem =
    isAdmin && isEasierPlanning && trip.areDatesTentative === true
      ? option({
          label: 'These are the dates',
          value: 'dates-are-set',
          icon: <CalendarCheck className='h-4 w-4' />,
          onClick: () => {
            setIsMobileActionsOpen(false);
            void handleDatesAreSet();
          },
        })
      : null;
  const cityActionItem = canEdit
    ? option({
        label: trip.city ? 'Change city' : 'Set city',
        value: 'city',
        icon: <MapPin className='h-4 w-4' />,
        onClick: () => {
          setEditingField('city');
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const mealsActionItem = canEdit
    ? option({
        label: 'Meals to plan',
        value: 'meals',
        icon: <Utensils className='h-4 w-4' />,
        onClick: () => {
          setEditingField('meals');
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const shortcutsActionItem = !isSmallScreen
    ? option({
        label: 'Keyboard shortcuts',
        value: 'shortcuts',
        icon: <Keyboard className='h-4 w-4' />,
        onClick: () => setIsShortcutsOpen(true),
      })
    : null;
  const coverActionItem = canEdit
    ? option({
        label: 'Set cover photo',
        value: 'cover',
        icon: <Image className='h-4 w-4' />,
        onClick: () => {
          setEditingField('cover');
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const isSettingsScreen = isEasierPlanning && canEdit;
  const tripSettingsActionItem = isSettingsScreen
    ? option({
        label: 'Trip settings',
        value: 'trip-settings',
        icon: <Settings2 className='h-4 w-4' />,
        onClick: () => {
          setIsTripSettingsOpen(true);
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const announcementActionItem = canEdit
    ? option({
        label: 'Post announcement',
        value: 'announcement',
        icon: <Megaphone className='h-4 w-4' />,
        onClick: () => {
          setIsAnnouncementFormOpen(true);
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const handleOpenMembers = () => {
    setIsMobileActionsOpen(false);
    setSectionTab('members');
  };
  const travelActionItem = option({
    label: 'Your travel',
    value: 'travel',
    icon: <Plane className='h-4 w-4' />,
    onClick: () => openTravelFlow(),
  });
  const membersActionItem = isEasierPlanning
    ? // eslint-disable-next-line react-hooks/refs -- the anchor ref is only read in a frame callback after the tap
      option({
        label: 'Members',
        value: 'members',
        icon: <Users className='h-4 w-4' />,
        onClick: handleOpenMembers,
      })
    : null;
  const historyActionItem = isEasierPlanning
    ? option({
        label: 'History',
        value: 'history',
        icon: <HistoryIcon className='h-4 w-4' />,
        onClick: () => {
          setIsHistoryOpen(true);
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const printActionItem = isEasierPlanning
    ? option({
        label: 'Print the plan',
        value: 'print',
        icon: <Printer className='h-4 w-4' />,
        onClick: () => {
          setIsPrintOpen(true);
          setIsMobileActionsOpen(false);
        },
      })
    : null;
  const walletActionItem =
    isWalletCardOpen &&
    getDeviceWallet() !== 'GOOGLE' &&
    trip.members[currentUserId] !== undefined
      ? option({
          label: 'Add to Wallet',
          value: 'wallet',
          icon: <WalletCards className='h-4 w-4' />,
          onClick: () => {
            setIsWalletSheetOpen(true);
            setIsMobileActionsOpen(false);
          },
        })
      : null;
  const copyMarkdownActionItem = option({
    label: 'Copy trip as Markdown',
    value: 'copy-markdown',
    icon: <ClipboardCopy className='h-4 w-4' />,
    onClick: () => void handleCopyTripMarkdown(),
  });
  const archiveActionItem = isAdmin
    ? option({
        label: trip.isArchived ? 'Unarchive trip' : 'Archive trip',
        value: 'archive',
        icon: trip.isArchived ? (
          <ArchiveRestore className='h-4 w-4' />
        ) : (
          <Archive className='h-4 w-4' />
        ),
        onClick: () => void handleToggleArchived(),
      })
    : null;
  const deleteActionItem = isAdmin
    ? option({
        label: 'Delete trip',
        value: 'delete',
        icon: <Trash2 className='h-4 w-4' />,
        onClick: () => void handleDeleteTrip(),
      })
    : null;
  // The option() factory has no destructive styling hook, so the desktop dropdown's
  // delete entry is rendered as custom content instead — the mobile drawer already
  // applies its own red styling directly from `deleteActionItem` above.
  const deleteDesktopMenuItem = isAdmin
    ? custom(() => (
        <Button
          type='button'
          variant='tertiary'
          className='text-destructive! hover:bg-destructive/10 w-full justify-start gap-2 rounded-none px-3 py-2 text-sm'
          onClick={() => void handleDeleteTrip()}
        >
          <Trash2 className='h-4 w-4' />
          Delete trip
        </Button>
      ))
    : null;

  const fieldActionItems = isSettingsScreen
    ? [tripSettingsActionItem, canEditDates ? null : datesAreSetActionItem]
    : [datesAreSetActionItem, cityActionItem, mealsActionItem, coverActionItem];
  const actionItems = [
    ...fieldActionItems,
    announcementActionItem,
    travelActionItem,
    membersActionItem,
    historyActionItem,
    printActionItem,
    walletActionItem,
    copyMarkdownActionItem,
    shortcutsActionItem,
    archiveActionItem,
    deleteDesktopMenuItem,
  ].filter((item): item is NonNullable<typeof item> => item !== null);
  const groupedEditActionItems = (
    isSettingsScreen
      ? [tripSettingsActionItem, canEditDates ? null : datesAreSetActionItem]
      : [
          titleActionItem,
          datesActionItem,
          datesAreSetActionItem,
          cityActionItem,
          mealsActionItem,
          coverActionItem,
        ]
  ).filter((item): item is NonNullable<typeof item> => item !== null);
  const standaloneActionItems = [
    announcementActionItem,
    travelActionItem,
    membersActionItem,
    historyActionItem,
    printActionItem,
    walletActionItem,
    copyMarkdownActionItem,
    archiveActionItem,
  ].filter((item): item is NonNullable<typeof item> => item !== null);

  const hasTripActions =
    actionItems.length > 0 ||
    groupedEditActionItems.length > 0 ||
    standaloneActionItems.length > 0;

  const moreButtonTrigger = (
    <Button
      type='button'
      variant='tertiary'
      size='sm'
      aria-label='Trip actions'
      className='h-10 min-w-10 bg-transparent! px-2'
      onClick={isSmallScreen ? () => setIsMobileActionsOpen(true) : undefined}
    >
      <MoreHorizontal className='h-4 w-4' />
    </Button>
  );

  const openIdeasOn = (ideaType: IdeaType | null) => {
    setSectionTab('ideas');
    setIdeasOpenType(ideaType);
  };
  const planningTrip = isStopDeferred
    ? { ...trip, planningStartedAt: null, planningStartedBy: null }
    : isStartDeferred
      ? {
          ...trip,
          planningStartedAt: trip.planningStartedAt ?? now,
          planningStartedBy: trip.planningStartedBy ?? currentUserId,
        }
      : trip;
  const isIdeating =
    isEasierPlanning &&
    getTripPhase(planningTrip, countPlanned(events), now) === 'ideating';
  const canGoBackToIdeas =
    isEasierPlanning &&
    isAdmin &&
    planningTrip.planningStartedAt !== null &&
    !isStartDeferred &&
    canStopPlanning(events);

  const toastSkipped = (titles: string[]) =>
    titles.length > 0 &&
    addToast({
      title:
        titles.length === 1
          ? `${titles[0]} was already on the plan`
          : `${titles.length} ideas were already on the plan`,
      type: 'info',
    });

  const handleStartPlanning = (staged: StagedPlacement[]) => {
    const state = store.getState();
    const liveIds = selectLiveItineraryIds(state, trip.id);
    const latest =
      state.waypoint.ideas.tripId === trip.id ? state.waypoint.ideas.items : [];
    const isPlaced = (idea: { id: string }) => {
      const current = latest.find((candidate) => candidate.id === idea.id);
      return current === undefined || isIdeaOnItinerary(current, liveIds);
    };
    const dropped: string[] = [];
    const kept = staged.flatMap((item): StagedPlacement[] => {
      if (item.kind === 'ADD') {
        if (!isPlaced(item.idea)) return [item];
        dropped.push(item.idea.title);
        return [];
      }
      const open = item.ideas.filter((idea) => !isPlaced(idea));
      dropped.push(...item.ideas.filter(isPlaced).map((idea) => idea.title));
      if (open.length === 2) return [item];
      return open.length === 0
        ? []
        : [
            {
              kind: 'ADD',
              idea: open[0],
              dayIndex: item.dayIndex,
              mealType: item.mealType,
              startTime: item.startTime,
              partOfDay: null,
            },
          ];
    });
    const added = kept.reduce(
      (total, item) => total + (item.kind === 'ADD' ? 1 : 2),
      0,
    );
    setIsStartPlanningOpen(false);
    toastSkipped(dropped);
    deferAction(
      startPlanningKey,
      `Planning started${added > 0 ? ` · ${added} ${added === 1 ? 'idea' : 'ideas'} added` : ''}`,
      async () => {
        try {
          const result = await dispatch(
            startPlanning({ uid: currentUserId, trip, staged: kept }),
          ).unwrap();
          await waitForTrip((current) => current.planningStartedAt !== null);
          toastSkipped(result.skipped);
          if (result.unsent.length > 0) {
            addToast({
              title:
                result.unsent.length === 1
                  ? `${result.unsent[0]} didn't make it onto the plan`
                  : `${result.unsent.length} ideas didn't make it onto the plan`,
              description: 'They’re still in Ideas, ready to add.',
              type: 'warning',
            });
          }
          return null;
        } catch (error) {
          return typeof error === 'string'
            ? error
            : "That didn't save. Try again in a moment.";
        }
      },
    );
  };

  const handleStopPlanning = () =>
    deferAction(stopPlanningKey, 'Back to collecting ideas', async () => {
      try {
        await dispatch(stopPlanning({ uid: currentUserId, trip })).unwrap();
        await waitForTrip((current) => current.planningStartedAt === null);
        return null;
      } catch (error) {
        return typeof error === 'string'
          ? error
          : "That didn't save. Try again in a moment.";
      }
    });

  const ideasOverview = !isEasierPlanning &&
    (hasAppNav ? sectionTab === '' : isIdeaBoardProminent) && (
      <div className='mt-5'>
        <IdeasOverview
          trip={trip}
          currentUserId={currentUserId}
          canAdd={canAddIdeas}
          isProminent={isIdeaBoardProminent}
          onOpen={() => setSectionTab('ideas')}
          onAdd={setIdeaFormType}
        />
      </div>
    );

  const renderMembers = () =>
    isEasierPlanning ? (
      <MembersScreen
        trip={trip}
        currentUserId={currentUserId}
        onAddTravelFor={openTravelFor}
      />
    ) : (
      <MembersSection trip={trip} currentUserId={currentUserId} />
    );

  const renderChecklist = () =>
    isEasierPlanning ? (
      <ChecklistScreen
        key={sentToDo?.at ?? 0}
        trip={trip}
        currentUserId={currentUserId}
        pick={checklistCategory}
        onPickChange={setChecklistCategory}
        initialItemId={sentToDo?.itemId ?? null}
      />
    ) : (
      <ChecklistSection
        key={sentToDo?.at ?? 0}
        trip={trip}
        currentUserId={currentUserId}
        categoryPick={checklistCategory}
        onCategoryPickChange={setChecklistCategory}
        initialItemId={sentToDo?.itemId ?? null}
      />
    );

  const renderSubviewSection = () => {
    if (sectionTab === 'members') return renderMembers();
    if (sectionTab === 'stays')
      return (
        <StaysSection
          trip={trip}
          currentUserId={currentUserId}
          onOpenStayIdeas={() => openIdeasOn('STAY')}
        />
      );
    if (sectionTab === 'rentals')
      return <RentalsSection trip={trip} currentUserId={currentUserId} />;
    if (sectionTab === 'checklist') return renderChecklist();
    return (
      <IdeasSection
        key={ideasOpenType ?? 'ideas'}
        trip={trip}
        currentUserId={currentUserId}
        canAdd={canAddIdeas}
        initialIdeaType={ideasOpenType}
        onAdd={setIdeaFormType}
      />
    );
  };

  const titleRef = useRef<HTMLHeadingElement>(null);
  const backButton = (
    <Button
      type='button'
      variant='link'
      className={join(
        'px-0',
        isSmallScreen
          ? '-ml-2 h-10 w-10 justify-center p-0'
          : isActive && 'h-auto p-0',
      )}
      aria-label={isNestedScreen ? 'Back to Overview' : 'Back to My Trips'}
      onClick={isNestedScreen ? () => setSectionTab('') : onBack}
    >
      <ChevronLeft className={isSmallScreen ? 'h-6 w-6' : undefined} />
      {!isSmallScreen && 'Back to My Trips'}
    </Button>
  );
  const phoneActions = (
    <div className='flex shrink-0 items-center gap-1.5 pl-2'>
      {isActive && (
        <NotificationsIndicator
          trip={trip}
          currentUserId={currentUserId}
          isSmallScreen
        />
      )}
      {isActive && !isEasierPlanning && (
        <SharedAlbumSection
          trip={trip}
          currentUserId={currentUserId}
          variant='icon'
        />
      )}
      {sectionTab === 'overview' && (
        <Button
          type='button'
          variant='tertiary'
          size='sm'
          aria-label='Copy timeline as Markdown'
          title='Copy timeline as Markdown'
          className='h-10 min-w-10 bg-transparent! px-2'
          onClick={() => void handleCopyTimelineMarkdown()}
        >
          <ClipboardCopy className='h-4 w-4' />
        </Button>
      )}
      <Button
        type='button'
        variant='tertiary'
        size='sm'
        aria-label='Copy trip link'
        title='Copy trip link'
        className='h-10 min-w-10 bg-transparent! px-2'
        onClick={() => void handleCopyTripLink()}
      >
        <Link className='h-4 w-4' />
      </Button>
      {hasTripActions && moreButtonTrigger}
    </div>
  );

  return (
    <RelatedFlowProvider trip={trip} currentUserId={currentUserId}>
      <MemberNamesProbe memberIds={memberIds} />
      {hasAppNav && subviewTitle === undefined && sectionTab !== '' && (
        <TabBackStep onBack={() => setSectionTab('')} />
      )}
      {subviewTitle !== undefined && (
        <Subview title={subviewTitle} onClose={closeSubview}>
          {renderSubviewSection()}
        </Subview>
      )}
      {subviewTitle === undefined && (
        <div className='page'>
          <div
            className={join(
              'mx-auto max-w-4xl',
              isActive
                ? 'space-y-2.5 pb-3 sm:space-y-6 sm:py-8'
                : 'space-y-6 pb-8 sm:py-8',
              hasAppNav
                ? isActive
                  ? 'pb-44'
                  : 'pb-24'
                : isActive && 'pb-40 sm:pb-28',
            )}
          >
            {isSmallScreen ? (
              <StickyAppBar
                title={trip.title}
                titleRef={titleRef}
                leading={backButton}
                trailing={phoneActions}
                className='mb-3'
              />
            ) : (
              <div className='flex items-center justify-between'>
                {backButton}
              </div>
            )}
            {isDeleting && (
              <p role='status' className='text-muted-foreground text-sm'>
                Deleting this trip…
              </p>
            )}
            <div>
              {trip.coverImageUrl && showHeaderExtras && (
                <FallbackImage
                  src={trip.coverImageUrl}
                  alt={`${trip.title} cover`}
                  className={join(
                    'mb-4 w-full rounded-lg object-cover',
                    // Kept slim on an active trip — the live status below is the point,
                    // and every bit of vertical space matters on a mobile screen.
                    isActive ? 'h-20 sm:h-48' : 'h-48',
                  )}
                />
              )}
              <div
                className={join(
                  'flex flex-wrap items-start justify-between',
                  isActive ? 'gap-2' : 'gap-3',
                )}
              >
                <div className='w-full min-w-0 sm:w-auto'>
                  <div
                    className={join(
                      'group flex flex-wrap items-center gap-2',
                      canEdit && !isSmallScreen && 'cursor-pointer',
                    )}
                    onClick={
                      canEdit && !isSmallScreen
                        ? () => setEditingField('title')
                        : undefined
                    }
                  >
                    <h1
                      ref={titleRef}
                      className={join(
                        'font-semibold',
                        isActive ? 'text-2xl' : 'text-3xl',
                        !showHeaderExtras && 'text-xl',
                      )}
                    >
                      {trip.title}
                    </h1>
                    {canEdit && !isSmallScreen && (
                      <Pencil className='text-muted-foreground h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100' />
                    )}
                    {isActive && (
                      <Badge variant='success' use='status'>
                        Active
                      </Badge>
                    )}
                    {trip.isArchived && <Badge variant='muted'>Archived</Badge>}
                  </div>
                  <div
                    className={join(
                      'group mt-1 flex w-fit flex-col items-start gap-x-2 gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-center',
                      !showHeaderExtras && 'hidden',
                      canEditDates && !isSmallScreen && 'cursor-pointer',
                    )}
                    onClick={
                      canEditDates && !isSmallScreen
                        ? () => setEditingField('dates')
                        : undefined
                    }
                    title={
                      canEdit && !canEditDates
                        ? 'Dates are fixed for this trip'
                        : undefined
                    }
                  >
                    {isActive && isEasierPlanning ? (
                      <LiveDayMeta trip={trip} now={now} />
                    ) : (
                      <p className='text-muted-foreground'>
                        {formatDateUTC(trip.startDate)} -{' '}
                        {formatDateUTC(trip.endDate)}
                        {trip.areDatesTentative === true && (
                          <span className='whitespace-nowrap'>
                            {' '}
                            · dates not final
                          </span>
                        )}
                      </p>
                    )}
                    {trip.city && (
                      <>
                        <span
                          aria-hidden
                          className='text-muted-foreground max-sm:hidden'
                        >
                          ·
                        </span>
                        <p className='text-muted-foreground flex items-center gap-1 text-sm'>
                          <MapPin className='h-3.5 w-3.5 shrink-0' />
                          {getCityLabel(trip.city)}
                        </p>
                      </>
                    )}
                    {trip.timezone && (
                      <>
                        <span
                          aria-hidden
                          className='text-muted-foreground max-sm:hidden'
                        >
                          ·
                        </span>
                        <p className='text-muted-foreground flex items-center gap-1 text-sm'>
                          <Globe className='h-3.5 w-3.5 shrink-0' />
                          {formatTimezoneLabel(trip.timezone)}
                        </p>
                      </>
                    )}
                    {canEditDates && !isSmallScreen && (
                      <Pencil className='text-muted-foreground h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100' />
                    )}
                  </div>
                </div>
                {!isSmallScreen && (
                  <div className='flex shrink-0 items-center gap-1.5 sm:gap-2'>
                    {isActive && (
                      <NotificationsIndicator
                        trip={trip}
                        currentUserId={currentUserId}
                        isSmallScreen={false}
                      />
                    )}
                    <Button
                      type='button'
                      variant='tertiary'
                      size='sm'
                      aria-label='Copy trip link'
                      title='Copy trip link'
                      className='bg-transparent! px-2'
                      onClick={() => void handleCopyTripLink()}
                    >
                      <Link className='h-4 w-4' />
                    </Button>
                    {hasTripActions && (
                      <DropdownMenu
                        items={actionItems}
                        trigger={moreButtonTrigger}
                        placement='bottom'
                        alignment='end'
                      />
                    )}
                  </div>
                )}
              </div>
              {showHeaderExtras && !isEasierPlanning && (
                <div className={join('mt-3', isActive && 'hidden sm:block')}>
                  <SharedAlbumSection
                    trip={trip}
                    currentUserId={currentUserId}
                  />
                </div>
              )}
            </div>
            {hasAppNav && sectionTab === '' && (
              <div className='mt-4'>
                <TripEntryPoints
                  trip={trip}
                  currentUserId={currentUserId}
                  onOpen={setSectionTab}
                  includeLogistics={isActive}
                  hasAlbumDoor={isEasierPlanning}
                  hasIdeasDoor={isEasierPlanning}
                />
              </div>
            )}
            {showOverviewHud && (
              <div className='mt-5 sm:mt-4'>
                <OverviewSection
                  trip={trip}
                  currentUserId={currentUserId}
                  onViewDay={handleViewDay}
                  onOpenToDo={openToDo}
                  scrubberSlot={hasScrubber ? scrubberSlot : null}
                  onOpenTravel={openTravelById}
                  onAddTravelFor={openTravelFor}
                />
              </div>
            )}
            {(hasAppNav ? sectionTab === '' : true) &&
              isEasierPlanning &&
              !isActive &&
              toTripDayTime(trip, now).dayIndex === -1 && (
                <EveHeadsUp
                  trip={trip}
                  currentUserId={currentUserId}
                  now={now}
                  onOpenToDo={openToDo}
                  onOpenDay={handleViewDay}
                />
              )}
            {(hasAppNav ? sectionTab === '' : true) && isEasierPlanning && (
              <div className='mt-5'>
                <NeedsYou
                  key={`${currentUserId}:${trip.id}`}
                  trip={planningTrip}
                  currentUserId={currentUserId}
                  onOpenTab={setSectionTab}
                  onAddIdea={() => setIdeaFormType('ACTIVITY')}
                  onOpenToDo={openToDo}
                  onOpenDay={handleOpenToDecide}
                  onOpenTravel={openTravelFlow}
                />
              </div>
            )}
            {(hasAppNav ? sectionTab === '' : true) &&
              isEasierPlanning &&
              !showProgress && (
                <div className='mt-6'>
                  {isIdeating ? (
                    <IdeasWaitingBlock
                      trip={planningTrip}
                      currentUserId={currentUserId}
                      canAdd={canAddIdeas}
                      canStartPlanning={isAdmin}
                      onStartPlanning={() => setIsStartPlanningOpen(true)}
                      onAddByHand={() => setIdeaFormType('RESTAURANT')}
                      onOpen={openIdeasOn}
                    />
                  ) : (
                    <TripSoFar
                      trip={planningTrip}
                      isStarting={isStartDeferred}
                      onStopPlanning={
                        canGoBackToIdeas ? handleStopPlanning : undefined
                      }
                      onOpenDay={handleViewDay}
                      onSeeAll={() => {
                        setSectionTab('overview');
                        setDayTab('all');
                      }}
                    />
                  )}
                </div>
              )}
            {(hasAppNav ? sectionTab === '' : true) && !isEasierPlanning && (
              <div className='mt-5'>
                <TravelPrompts
                  trip={trip}
                  currentUserId={currentUserId}
                  onOpenTravel={openTravelFlow}
                />
              </div>
            )}
            {isIdeaBoardProminent && ideasOverview}
            {(hasAppNav ? sectionTab === '' : true) && !isEasierPlanning && (
              <PackingSuggestionsEntry
                key={`${currentUserId}:${trip.id}`}
                trip={trip}
                currentUserId={currentUserId}
              />
            )}
            {(hasAppNav ? sectionTab === '' : true) && !isEasierPlanning && (
              <ChecklistOverview
                trip={trip}
                currentUserId={currentUserId}
                onOpen={(category) => {
                  setSectionTab('checklist');
                  setChecklistCategory(category);
                }}
              />
            )}
            {hasAppNav && sectionTab === '' && !isActive && (
              <div className='mt-5 space-y-3'>
                <StaysEntry onOpen={() => setSectionTab('stays')} />
                <RentalsEntry onOpen={() => setSectionTab('rentals')} />
              </div>
            )}
            {!isIdeaBoardProminent && ideasOverview}
            {!hasAppNav && <hr className='border-border mt-4' />}
            <div
              ref={tabsAnchorRef}
              aria-hidden='true'
              className='scroll-mt-20'
            />
            <Tabs
              value={sectionTab}
              onValueChange={setSectionTab}
              tabsWidth='full'
              variant='pills'
            >
              {!hasAppNav && (
                <TabsList>
                  <TabsTrigger value='overview'>
                    <span title='Timeline (T)'>Timeline</span>
                  </TabsTrigger>
                  <TabsTrigger value='members'>
                    <span title='Members (M)'>Members</span>
                  </TabsTrigger>
                  <TabsTrigger value='expenses'>
                    <span title='Expenses (E)'>Expenses</span>
                  </TabsTrigger>
                  <TabsTrigger value='stays'>
                    <span title='Stays (S)'>Stays</span>
                  </TabsTrigger>
                  <TabsTrigger value='rentals'>
                    <span title='Rentals (R)'>Rentals</span>
                  </TabsTrigger>
                  <TabsTrigger value='checklist'>
                    <span title='Checklist (C)'>Checklist</span>
                  </TabsTrigger>
                  <TabsTrigger value='ideas'>
                    <span title='Ideas (I)'>Ideas</span>
                  </TabsTrigger>
                </TabsList>
              )}
              {sectionTab !== '' && !hasAppNav && (
                <div className='mt-4 flex justify-center'>
                  <Button
                    type='button'
                    variant='link'
                    size='sm'
                    className='h-auto p-0 text-xs'
                    title='Overview (O)'
                    onClick={() => setSectionTab('')}
                  >
                    Collapse view
                  </Button>
                </div>
              )}
              <TabsContent value='overview'>
                <TimelineSection
                  trip={trip}
                  onOpenTravel={openTravelById}
                  onAddTravelFor={openTravelFor}
                  events={events}
                  currentUserId={currentUserId}
                  activeDayTab={dayTab}
                  onActiveDayTabChange={setDayTab}
                  onCopyTimeline={() => void handleCopyTimelineMarkdown()}
                  onOpenIdeas={() => setSectionTab('ideas')}
                />
              </TabsContent>
              <TabsContent value='members'>{renderMembers()}</TabsContent>
              <TabsContent value='expenses'>
                <ExpensesSection trip={trip} currentUserId={currentUserId} />
              </TabsContent>
              <TabsContent value='stays'>
                <StaysSection
                  trip={trip}
                  currentUserId={currentUserId}
                  onOpenStayIdeas={() => openIdeasOn('STAY')}
                />
              </TabsContent>
              <TabsContent value='rentals'>
                <RentalsSection trip={trip} currentUserId={currentUserId} />
              </TabsContent>
              <TabsContent value='checklist'>{renderChecklist()}</TabsContent>
              <TabsContent value='ideas'>
                <IdeasSection
                  key={ideasOpenType ?? 'ideas'}
                  trip={trip}
                  currentUserId={currentUserId}
                  canAdd={canAddIdeas}
                  initialIdeaType={ideasOpenType}
                  onAdd={setIdeaFormType}
                />
              </TabsContent>
            </Tabs>
          </div>
          {isActive && !(isEasierPlanning && showOverviewHud) && (
            <NowPill trip={trip} currentUserId={currentUserId} />
          )}
          {hasAppNav ? (
            <TripBottomNav
              trip={trip}
              now={now}
              value={navTab}
              showProgress={showProgress}
              strip={hasScrubber ? <div ref={setScrubberSlot} /> : undefined}
              overdueCount={overdueCount}
              onChange={setSectionTab}
            />
          ) : (
            showProgress && (
              <div
                className={join(
                  'border-border bg-background/95 fixed inset-x-0 bottom-0 z-10 border-t backdrop-blur',
                  !hasScrubber && 'flex h-10 items-center',
                )}
              >
                {hasScrubber ? (
                  <div ref={setScrubberSlot} />
                ) : (
                  <TripProgressBar trip={trip} now={now} />
                )}
              </div>
            )
          )}
        </div>
      )}
      <AnnouncementFormModal
        key={isAnnouncementFormOpen ? 'open' : 'closed'}
        isOpen={isAnnouncementFormOpen}
        isSubmitting={isSubmittingAnnouncement}
        onSubmit={handlePostAnnouncement}
        onClose={() => setIsAnnouncementFormOpen(false)}
      />
      <IdeaFormModal
        key={`idea-${ideaFormType ?? 'closed'}`}
        isOpen={ideaFormType !== null}
        trip={trip}
        currentUserId={currentUserId}
        defaultType={ideaFormType ?? 'RESTAURANT'}
        canPost={canAddIdeas}
        isSubmitting={isSubmittingIdea}
        onSubmit={handlePostIdea}
        onClose={() => setIdeaFormType(null)}
      />
      {isStartPlanningOpen && (
        <StartPlanningSubview
          trip={trip}
          events={events}
          onClose={() => setIsStartPlanningOpen(false)}
          onStart={handleStartPlanning}
        />
      )}
      {betweenBookingId !== null && (
        <BetweenBookingSheet
          trip={trip}
          currentUserId={currentUserId}
          travelInfoId={betweenBookingId}
          onClose={() => setTravelFlow(null)}
        />
      )}
      {travelFlow !== null && betweenBookingId === null && (
        <TravelInfoFlow
          isOpen
          trip={trip}
          currentUserId={currentUserId}
          direction={travelFlow.direction}
          travelInfoId={travelFlow.travelInfoId ?? null}
          isAsked={travelFlow.isAsked ?? false}
          forUid={travelFlow.forUid ?? null}
          onClose={() => setTravelFlow(null)}
        />
      )}
      {isHistoryOpen && (
        <HistoryScreen
          trip={trip}
          currentUserId={currentUserId}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}
      {isWalletSheetOpen && (
        <AddToWallet
          tripId={trip.id}
          onClose={() => setIsWalletSheetOpen(false)}
        />
      )}
      {isPrintOpen && (
        <PrintPlanScreen
          trip={trip}
          events={events}
          currentUserId={currentUserId}
          onClose={() => setIsPrintOpen(false)}
        />
      )}
      {isTripSettingsOpen && (
        <TripSettings
          trip={trip}
          currentUserId={currentUserId}
          canEditDates={canEditDates}
          onEdit={setEditingField}
          onClose={() => setIsTripSettingsOpen(false)}
        />
      )}
      <EditTripTitleModal
        key={`title-${editingField === 'title' ? 'open' : 'closed'}`}
        isOpen={editingField === 'title'}
        trip={trip}
        isSubmitting={isSubmittingTripEdit}
        onSubmit={handleEditTrip}
        onClose={() => setEditingField(null)}
      />
      <EditTripCityModal
        key={`city-${editingField === 'city' ? 'open' : 'closed'}`}
        isOpen={editingField === 'city'}
        trip={trip}
        isSubmitting={isSubmittingTripEdit}
        onSubmit={handleSetCity}
        onClose={() => setEditingField(null)}
        onChangeTimezone={
          canEditDates ? () => setEditingField('dates') : undefined
        }
      />
      <EditTripMealsModal
        key={`meals-${editingField === 'meals' ? 'open' : 'closed'}`}
        isOpen={editingField === 'meals'}
        trip={trip}
        isSubmitting={isSubmittingTripEdit}
        onSubmit={handleSetWatchedMeals}
        onClose={() => setEditingField(null)}
        onSaveNow={isEasierPlanning ? saveWatchedMealsNow : undefined}
      />
      <DetailSheet
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        title='Keyboard shortcuts'
      >
        <div className='border-border mb-2 flex items-center justify-between gap-3 border-b pr-1 pb-3'>
          <span className='text-sm'>
            <span className='block font-medium'>Use keyboard shortcuts</span>
            <span className='text-muted-foreground block text-xs'>
              Single letters jump around this trip. Turn them off if they get in
              the way.
            </span>
          </span>
          <AppToggle
            checked={isUsingShortcuts}
            onCheckedChange={setIsUsingShortcuts}
            aria-label='Use keyboard shortcuts'
          />
        </div>
        <ul className='divide-border divide-y'>
          {[
            ...TRIP_TAB_SHORTCUTS.map(({ key, label }) => ({
              key,
              label: `Go to ${label}`,
            })),
            ...OTHER_SHORTCUTS,
          ].map(({ key, label }) => (
            <li key={key} className='flex items-center gap-3 py-2 text-sm'>
              <kbd className='border-border bg-secondary w-8 shrink-0 rounded border px-1.5 py-0.5 text-center font-mono text-xs'>
                {key.toUpperCase()}
              </kbd>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </DetailSheet>
      <EditTripDatesModal
        key={`dates-${editingField === 'dates' ? 'open' : 'closed'}`}
        isOpen={editingField === 'dates'}
        trip={trip}
        isSubmitting={isSubmittingTripEdit}
        onSubmit={handleEditTrip}
        onClose={() => setEditingField(null)}
        onSetTentative={
          isAdmin && isEasierPlanning ? saveDatesTentative : undefined
        }
      />
      <EditTripCoverModal
        key={`cover-${editingField === 'cover' ? 'open' : 'closed'}`}
        isOpen={editingField === 'cover'}
        trip={trip}
        isSubmitting={isSubmittingTripEdit}
        onSubmit={handleEditTrip}
        onClose={() => setEditingField(null)}
      />
      <Drawer
        id={dialogId}
        isOpen={isMobileActionsOpen}
        onClose={onDialogClose}
        title='Trip actions'
      >
        <div className='space-y-4'>
          {[
            { items: groupedEditActionItems, destructive: false },
            ...standaloneActionItems.map((item) => ({
              items: [item],
              destructive: false,
            })),
            ...(deleteActionItem
              ? [{ items: [deleteActionItem], destructive: true }]
              : []),
          ].map(
            ({ items: groupItems, destructive }) =>
              groupItems.length > 0 && (
                <div
                  key={groupItems[0].value}
                  className='bg-muted/50 overflow-hidden rounded-lg'
                >
                  {groupItems.map((item) => (
                    <Button
                      key={item.value}
                      type='button'
                      variant='tertiary'
                      className={join(
                        'w-full justify-start gap-3 rounded-none px-3 py-2.5',
                        destructive &&
                          'text-destructive! hover:text-destructive!',
                      )}
                      onClick={item.onClick}
                    >
                      {item.icon}
                      {item.label}
                    </Button>
                  ))}
                </div>
              ),
          )}
        </div>
      </Drawer>
    </RelatedFlowProvider>
  );
}

/** Keeps member names where the copy action can read them without re-rendering the page on every profile update. */
// A phone's tab is its own screen over Overview, so the back gesture returns there before leaving the trip.
function TabBackStep({ onBack }: { onBack: () => void }) {
  usePageHistory(onBack);
  return null;
}

function MemberNamesProbe({ memberIds }: { memberIds: string[] }) {
  const profiles = useUserInfo(memberIds)?.map;
  useEffect(() => {
    latestMemberNames = Object.fromEntries(
      memberIds.map((uid) => [uid, profiles?.[uid]?.displayName ?? '']),
    );
    return () => {
      latestMemberNames = {};
    };
  }, [memberIds, profiles]);
  return null;
}

export default TripDetailPage;
