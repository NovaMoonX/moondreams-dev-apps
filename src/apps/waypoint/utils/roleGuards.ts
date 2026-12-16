import type { EventType, TimelineEvent, TripExpense, TripSpace, UserRole } from '@apps/waypoint/types';

export function getTripMember(trip: TripSpace, uid: string) {
  return trip.members[uid] ?? null;
}

export function isTripMember(trip: TripSpace, uid: string) {
  return getTripMember(trip, uid)?.uid === uid;
}

export function hasTripRole(
  trip: TripSpace,
  uid: string,
  roles: UserRole | UserRole[],
) {
  const member = getTripMember(trip, uid);
  const allowedRoles = Array.isArray(roles) ? roles : [roles];

  return member !== null && allowedRoles.includes(member.role);
}

export function isTripAdmin(trip: TripSpace, uid: string) {
  return hasTripRole(trip, uid, 'ADMIN');
}

export function canChangeRole(
  trip: TripSpace,
  currentUserId: string,
  targetUserId: string,
) {
  return (
    currentUserId !== targetUserId &&
    targetUserId !== trip.createdBy &&
    isTripAdmin(trip, currentUserId) &&
    isTripMember(trip, targetUserId)
  );
}

export function canRemoveMembers(
  trip: TripSpace,
  currentUserId: string,
  targetUserId: string,
) {
  return canChangeRole(trip, currentUserId, targetUserId);
}

const DAY_MS = 86_400_000;

// These gate who may write, so they use the same UTC boundaries as firestore.rules (which can't
// see the viewer's zone); the trip's display status is judged by the viewer's local day instead.
export function isTripActive(trip: TripSpace, now = Date.now()) {
  return now >= trip.startDate && now < trip.endDate + DAY_MS;
}

/** True once the trip has started, whether it's still ongoing or already over. */
export function hasTripStarted(trip: TripSpace, now = Date.now()) {
  return now >= trip.startDate;
}

/** Any member may post an idea, before or during the trip; only the itinerary narrows to Admins once it starts. */
export function canAddIdea(trip: TripSpace, uid: string) {
  return isTripMember(trip, uid);
}

/** Only an idea's own poster may edit it, in any trip phase. */
export function canEditIdea(trip: TripSpace, uid: string, idea: { addedByUid: string }) {
  return idea.addedByUid === uid && isTripMember(trip, uid);
}

/** The poster may delete their own idea; an Admin may also remove anyone's. */
export function canDeleteIdea(trip: TripSpace, uid: string, idea: { addedByUid: string }) {
  return canEditIdea(trip, uid, idea) || isTripAdmin(trip, uid);
}

/** Editing/deleting an already-existing item (event, stay, checklist item) narrows to
 * Admin-only while the trip is active — creating a new one follows `canCreateItem` instead. */
export function canEditExistingItem(trip: TripSpace, uid: string) {
  return isTripActive(trip) ? isTripAdmin(trip, uid) : hasTripRole(trip, uid, ['ADMIN', 'EDITOR']);
}

/** Archiving or restoring an event is Admin-only whatever the trip's phase. */
export function canArchiveEvent(trip: TripSpace, uid: string) {
  return isTripAdmin(trip, uid);
}

/** Creating a brand-new event/stay stays open to Editors before the trip starts, but
 * narrows to Admin-only once it has — an already-underway plan needs one steward, same
 * as editing an existing item. */
export function canCreateItem(trip: TripSpace, uid: string) {
  return hasTripStarted(trip) ? isTripAdmin(trip, uid) : hasTripRole(trip, uid, ['ADMIN', 'EDITOR']);
}

/** Who may change or delete a shared expense: its payer once one person paid it, else Admins and Editors. */
export function canChangeExpense(
  trip: TripSpace,
  uid: string,
  expense: Pick<TripExpense, 'status' | 'payerUid'>,
) {
  if (expense.status !== 'PAID' || expense.payerUid === null) {
    return hasTripRole(trip, uid, ['ADMIN', 'EDITOR']);
  }
  if (expense.payerUid === uid) {
    return isTripMember(trip, uid);
  }
  return !isTripMember(trip, expense.payerUid) && isTripAdmin(trip, uid);
}

/** The kinds of event a member may add just for themselves. */
export const OWN_EVENT_TYPES: EventType[] = ['ACTIVITY', 'DINING', 'FREE_TIME', 'ERRAND', 'OTHER'];

type OwnEventFields = Pick<TimelineEvent, 'createdBy' | 'attendeeTargetType' | 'eventType'> &
  Partial<Pick<TimelineEvent, 'outingId'>>;

/** Any member but a Viewer may add an event that is only theirs, before or during the trip. */
export function canAddOwnEvent(trip: TripSpace, uid: string) {
  return hasTripRole(trip, uid, ['ADMIN', 'EDITOR', 'COMMENTER']);
}

/** An event this member added for themselves: one of the everyday kinds, for named people, and not a stop of an outing. */
export function isOwnEvent(event: OwnEventFields, uid: string) {
  return (
    event.createdBy === uid &&
    event.attendeeTargetType === 'SPECIFIC_MEMBERS' &&
    OWN_EVENT_TYPES.includes(event.eventType) &&
    (event.outingId ?? null) === null
  );
}

/** Who may change or delete this event: the plan's stewards, or its author when it is their own thing. */
export function canChangeEvent(trip: TripSpace, uid: string, event: OwnEventFields) {
  return canEditExistingItem(trip, uid) || (canAddOwnEvent(trip, uid) && isOwnEvent(event, uid));
}

/** "I'm in" applies to an event for named people that is still on the plan; any member may tap it. */
export function canJoinEvent(
  trip: TripSpace,
  uid: string,
  event: Pick<TimelineEvent, 'attendeeTargetType' | 'isArchived' | 'eventType'> &
    Partial<Pick<TimelineEvent, 'outingId'>>,
) {
  return (
    isTripMember(trip, uid) &&
    event.attendeeTargetType === 'SPECIFIC_MEMBERS' &&
    event.eventType !== 'TRAVEL' &&
    event.eventType !== 'OUTING' &&
    (event.outingId ?? null) === null &&
    !event.isArchived
  );
}

/** Swapping an Other option into its event is the same call as changing the event. */
export function canSwapOption(trip: TripSpace, uid: string) {
  return canEditExistingItem(trip, uid);
}

/** An option's author takes it back; whoever may change the plan removes any. */
export function canDeleteOption(trip: TripSpace, uid: string, option: { createdBy: string }) {
  return canEditExistingItem(trip, uid) || (isTripMember(trip, uid) && option.createdBy === uid);
}
