import { useEffect } from 'react';

import { useAppDispatch } from '@/store';
import { clearFallback, reportFallback } from '@/lib/fallbacks/fallbacks';

import {
  startMyPendingRequestsListener,
  startTripPendingRequestsListener,
} from '../store/listeners/pendingRequestsListeners';
import {
  startMyEmailInvitesListener,
  startTripEmailInvitesListener,
} from '../store/listeners/emailInviteListeners';
import { startTripListener } from '../store/listeners/tripListeners';
import { startTripExpensesListener } from '../store/listeners/expenseListeners';
import { startPersonalExpensesListener } from '../store/listeners/personalExpenseListeners';
import { startPersonalChecklistListener } from '../store/listeners/personalChecklistListeners';
import {
  startPersonPrefsListener,
  startTripPrefsListener,
} from '../store/listeners/tripPrefsListeners';
import { startTripEventsListener } from '../store/listeners/eventListeners';
import { startEventOptionsListener } from '../store/listeners/eventOptionListeners';
import { startFlightStatusListener } from '../store/listeners/flightStatusListeners';
import { startTravelInfoListener } from '../store/listeners/travelInfoListeners';
import { startEventSuggestionsListener } from '../store/listeners/eventSuggestionListeners';
import { startAnnouncementsListener } from '../store/listeners/announcementListeners';
import { startIdeasListener } from '../store/listeners/ideaListeners';
import { startChecklistListener } from '../store/listeners/checklistListeners';
import { startTripStaysListener } from '../store/listeners/stayListeners';
import { startTripRentalsListener } from '../store/listeners/rentalListeners';
import {
  setMyPendingRequests,
  setTripPendingRequests,
} from '../store/slices/pendingRequestsSlice';
import { setMyEmailInvites, setTripEmailInvites } from '../store/slices/emailInvitesSlice';
import { setMyUidInvites, setTripUidInvites } from '../store/slices/uidInvitesSlice';
import {
  startMyUidInvitesListener,
  startTripUidInvitesListener,
} from '../store/listeners/uidInviteListeners';
import { setTrips } from '../store/slices/tripSlice';
import { clearExpenses, setExpenses } from '../store/slices/expensesSlice';
import { clearPersonalExpenses, setPersonalExpenses } from '../store/slices/personalExpensesSlice';
import { clearPersonalChecklist, setPersonalChecklist } from '../store/slices/personalChecklistSlice';
import {
  clearTripPrefs,
  setPersonPrefs,
  clearPersonPrefs,
  setTripPrefs,
} from '../store/slices/tripPrefsSlice';
import { clearEvents, setEvents } from '../store/slices/eventsSlice';
import {
  clearEventSuggestions,
  setEventSuggestions,
} from '../store/slices/eventSuggestionsSlice';
import { clearEventOptions, setEventOptions } from '../store/slices/eventOptionsSlice';
import { clearFlightStatuses, setFlightStatuses } from '../store/slices/flightStatusSlice';
import { clearTravelInfo, setTravelInfo } from '../store/slices/travelInfoSlice';
import {
  clearAnnouncements,
  setAnnouncements,
} from '../store/slices/announcementsSlice';
import { clearIdeas, setIdeas } from '../store/slices/ideasSlice';
import { setChecklist } from '../store/slices/checklistSlice';
import { clearStays, setStays } from '../store/slices/staysSlice';
import { clearRentals, setRentals } from '../store/slices/rentalsSlice';

interface UseWaypointSyncOptions {
  tripId: string | null;
  isTripAdmin: boolean;
  /** The signed-in user's email, to find invitations addressed to it. */
  email: string | null;
}

export function useWaypointSync(
  uid: string | null,
  { tripId, isTripAdmin, email }: UseWaypointSyncOptions,
) {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!uid) {
      dispatch(setTrips([]));
      dispatch(setMyPendingRequests([]));
      return;
    }

    const unsubscribeTrips = startTripListener(uid, (trips) => {
      dispatch(setTrips(trips));
    });
    const unsubscribeMyPendingRequests = startMyPendingRequestsListener(
      uid,
      (requests) => {
        dispatch(setMyPendingRequests(requests));
      },
    );

    return () => {
      unsubscribeTrips();
      unsubscribeMyPendingRequests();
    };
  }, [dispatch, uid]);

  useEffect(() => {
    return startMyEmailInvitesListener(uid ? email : null, (invites) => {
      dispatch(setMyEmailInvites(invites));
    });
  }, [dispatch, uid, email]);

  useEffect(() => {
    return startMyUidInvitesListener(uid ?? null, (invites) => {
      dispatch(setMyUidInvites(invites));
    });
  }, [dispatch, uid]);

  useEffect(() => {
    const activeTripId = isTripAdmin ? tripId : null;

    return startTripUidInvitesListener(activeTripId, (invites) => {
      dispatch(setTripUidInvites(invites));
    });
  }, [dispatch, tripId, isTripAdmin]);

  useEffect(() => {
    const activeTripId = isTripAdmin ? tripId : null;

    return startTripEmailInvitesListener(activeTripId, (invites) => {
      dispatch(setTripEmailInvites(invites));
    });
  }, [dispatch, tripId, isTripAdmin]);

  useEffect(() => {
    const activeTripId = isTripAdmin ? tripId : null;

    return startTripPendingRequestsListener(activeTripId, (requests) => {
      dispatch(setTripPendingRequests(requests));
    });
  }, [dispatch, tripId, isTripAdmin]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearExpenses());
      return;
    }

    return startTripExpensesListener(tripId, (expenses) => {
      dispatch(setExpenses({ tripId, expenses }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId || !uid) {
      dispatch(clearPersonalExpenses());
      return;
    }

    return startPersonalExpensesListener(uid, tripId, (expenses) => {
      dispatch(setPersonalExpenses({ tripId, expenses }));
    });
  }, [dispatch, uid, tripId]);

  useEffect(() => {
    if (!tripId || !uid) {
      dispatch(clearPersonalChecklist());
      return;
    }

    return startPersonalChecklistListener(uid, tripId, (items) => {
      dispatch(setPersonalChecklist({ tripId, items }));
    });
  }, [dispatch, uid, tripId]);

  useEffect(() => {
    const stop = startPersonPrefsListener(
      uid,
      (prefs) => {
        clearFallback('waypoint.mapsAppChoice');
        dispatch(setPersonPrefs(prefs));
      },
      (error) => {
        dispatch(clearPersonPrefs());
        reportFallback({
          key: 'waypoint.mapsAppChoice',
          feature: 'Maps app choice',
          wanted: 'The maps app this person chose for directions',
          used: 'Google Maps links, as before the choice existed',
          reason: 'Their saved choice could not be read',
          cause: { stage: 'personPrefsListener', detail: error.message },
          facts: [],
        });
      },
    );
    return () => {
      stop();
      dispatch(clearPersonPrefs());
    };
  }, [dispatch, uid]);

  useEffect(() => {
    if (!tripId || !uid) {
      dispatch(clearTripPrefs());
      return;
    }

    return startTripPrefsListener(uid, tripId, (prefs) => {
      dispatch(setTripPrefs({ tripId, prefs }));
    });
  }, [dispatch, uid, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearStays());
      return;
    }

    return startTripStaysListener(tripId, (stays) => {
      dispatch(setStays({ tripId, stays }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearRentals());
      return;
    }

    return startTripRentalsListener(tripId, (rentals) => {
      dispatch(setRentals({ tripId, rentals }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearEvents());
      return;
    }

    return startTripEventsListener(tripId, (events) => {
      dispatch(setEvents({ tripId, events }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearEventSuggestions());
      return;
    }

    return startEventSuggestionsListener(tripId, (suggestions) => {
      dispatch(setEventSuggestions({ tripId, suggestions }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearEventOptions());
      return;
    }

    return startEventOptionsListener(tripId, (options) => {
      dispatch(setEventOptions({ tripId, options }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearTravelInfo());
      return;
    }

    return startTravelInfoListener(tripId, (items) => {
      dispatch(setTravelInfo({ tripId, items }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearFlightStatuses());
      return;
    }

    return startFlightStatusListener(tripId, (items) => {
      dispatch(setFlightStatuses({ tripId, items }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearAnnouncements());
      return;
    }

    return startAnnouncementsListener(tripId, (announcements) => {
      dispatch(setAnnouncements({ tripId, announcements }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    if (!tripId) {
      dispatch(clearIdeas());
      return;
    }

    return startIdeasListener(tripId, (ideas) => {
      dispatch(setIdeas({ tripId, ideas }));
    });
  }, [dispatch, tripId]);

  useEffect(() => {
    return startChecklistListener(tripId, (items) => {
      dispatch(setChecklist({ tripId, items }));
    });
  }, [dispatch, tripId]);
}
