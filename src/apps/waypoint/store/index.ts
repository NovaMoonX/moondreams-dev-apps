import { combineReducers } from '@reduxjs/toolkit';

import type { RootState } from '@/store';

import {
  pendingRequestsReducer,
  type PendingRequestsState,
} from './slices/pendingRequestsSlice';
import { emailInvitesReducer, type EmailInvitesState } from './slices/emailInvitesSlice';
import { uidInvitesReducer, type UidInvitesState } from './slices/uidInvitesSlice';
import { tripReducer, type TripState } from './slices/tripSlice';
import {
  expensesReducer,
  type ExpensesState,
} from './slices/expensesSlice';
import {
  personalExpensesReducer,
  type PersonalExpensesState,
} from './slices/personalExpensesSlice';
import {
  personalChecklistReducer,
  type PersonalChecklistState,
} from './slices/personalChecklistSlice';
import { tripPrefsReducer, type TripPrefsState } from './slices/tripPrefsSlice';
import { eventsReducer, type EventsState } from './slices/eventsSlice';
import {
  eventSuggestionsReducer,
  type EventSuggestionsState,
} from './slices/eventSuggestionsSlice';
import { eventOptionsReducer, type EventOptionsState } from './slices/eventOptionsSlice';
import { travelInfoReducer, type TravelInfoState } from './slices/travelInfoSlice';
import { flightStatusReducer, type FlightStatusState } from './slices/flightStatusSlice';
import {
  announcementsReducer,
  type AnnouncementsState,
} from './slices/announcementsSlice';
import { ideasReducer, type IdeasState } from './slices/ideasSlice';
import {
  checklistReducer,
  type ChecklistState,
} from './slices/checklistSlice';
import { staysReducer, type StaysState } from './slices/staysSlice';
import { rentalsReducer, type RentalsState } from './slices/rentalsSlice';

export interface WaypointState {
  trip: TripState;
  expenses: ExpensesState;
  personalExpenses: PersonalExpensesState;
  personalChecklist: PersonalChecklistState;
  tripPrefs: TripPrefsState;
  events: EventsState;
  eventSuggestions: EventSuggestionsState;
  eventOptions: EventOptionsState;
  travelInfo: TravelInfoState;
  flightStatus: FlightStatusState;
  announcements: AnnouncementsState;
  ideas: IdeasState;
  checklist: ChecklistState;
  stays: StaysState;
  rentals: RentalsState;
  pendingRequests: PendingRequestsState;
  emailInvites: EmailInvitesState;
  uidInvites: UidInvitesState;
}

export const waypointReducer = combineReducers({
  trip: tripReducer,
  expenses: expensesReducer,
  personalExpenses: personalExpensesReducer,
  personalChecklist: personalChecklistReducer,
  tripPrefs: tripPrefsReducer,
  events: eventsReducer,
  eventSuggestions: eventSuggestionsReducer,
  eventOptions: eventOptionsReducer,
  travelInfo: travelInfoReducer,
  flightStatus: flightStatusReducer,
  announcements: announcementsReducer,
  ideas: ideasReducer,
  checklist: checklistReducer,
  stays: staysReducer,
  rentals: rentalsReducer,
  pendingRequests: pendingRequestsReducer,
  emailInvites: emailInvitesReducer,
  uidInvites: uidInvitesReducer,
});

export const selectWaypoint = (state: RootState): WaypointState =>
  state.waypoint;

export { type TripState } from './slices/tripSlice';
export { type PendingRequestsState } from './slices/pendingRequestsSlice';
export { type EmailInvitesState } from './slices/emailInvitesSlice';
export { type UidInvitesState } from './slices/uidInvitesSlice';
export { type ExpensesState } from './slices/expensesSlice';
export { type PersonalExpensesState } from './slices/personalExpensesSlice';
export { type PersonalChecklistState } from './slices/personalChecklistSlice';
export { type TripPrefsState } from './slices/tripPrefsSlice';
export { type EventsState } from './slices/eventsSlice';
export { type EventSuggestionsState } from './slices/eventSuggestionsSlice';
export { type EventOptionsState } from './slices/eventOptionsSlice';
export { type TravelInfoState } from './slices/travelInfoSlice';
export { type FlightStatusState } from './slices/flightStatusSlice';
export { type AnnouncementsState } from './slices/announcementsSlice';
export { type IdeasState } from './slices/ideasSlice';
export { type ChecklistState } from './slices/checklistSlice';
export { type StaysState } from './slices/staysSlice';
export { type RentalsState } from './slices/rentalsSlice';
