import type { TripCity, TripSpace } from '@apps/waypoint/types';

export const TRIP_COLLECTION_PATH = ['apps', 'waypoint', 'trips'] as const;

export interface CreateTripValues {
  id: string;
  title: string;
  startDate: number;
  endDate: number;
  timezone: string;
  city?: TripCity | null;
  createdBy: string;
  createdAt: number;
  inviteCode?: string | null;
  areDatesTentative?: boolean;
  sharedAlbumUrl?: string | null;
  tags?: string[];
}

export function createTripSpace(values: CreateTripValues): TripSpace {
  const trip: TripSpace = {
    id: values.id,
    title: values.title,
    coverImageUrl: null,
    startDate: values.startDate,
    endDate: values.endDate,
    defaultCurrency: null,
    isArchived: false,
    members: {
      [values.createdBy]: {
        uid: values.createdBy,
        role: 'ADMIN',
        joinedAt: values.createdAt,
      },
    },
    inviteCode: values.inviteCode ?? null,
    sharedAlbumUrl: values.sharedAlbumUrl ?? null,
    sharedAlbumSetByUid: values.sharedAlbumUrl ? values.createdBy : null,
    sharedAlbumSetAt: values.sharedAlbumUrl ? values.createdAt : null,
    photosAddedBy: {},
    timeModel: 'RELATIVE',
    timezone: values.timezone,
    city: values.city ?? null,
    noExpenseKeys: [],
    checklistLabels: [],
    stayCriteria: [],
    watchedMeals: null,
    areDatesTentative: values.areDatesTentative ?? false,
    tags: values.tags ?? [],
    routeSettings: null,
    planningStartedAt: null,
    planningStartedBy: null,
    dateShiftStatus: null,
    createdBy: values.createdBy,
    createdAt: values.createdAt,
    lastEditedAt: values.createdAt,
  };

  return trip;
}

export function validateTripDates(
  startDate: number,
  endDate: number,
): string | null {
  if (!Number.isFinite(startDate) || !Number.isFinite(endDate)) {
    return 'Enter both trip dates.';
  }

  if (endDate < startDate) {
    return 'The end date must be on or after the start date.';
  }

  return null;
}
