import type { ReceiptKind } from '@/lib/receipts/receiptTypes';
import { fromDateInputValue } from '@/utils/dateInputUtils';
import { getDayCount } from '@/utils/dateRangeUtils';
import { MAX_DAYS_OUTSIDE_TRIP } from '@apps/waypoint/constants';
import type { ExpenseCategory, TripSpace } from '@apps/waypoint/types';

const RECEIPT_KIND_CATEGORIES: Record<ReceiptKind, ExpenseCategory> = {
  RESTAURANT: 'FOOD',
  GROCERY: 'FOOD',
  TRANSPORT: 'TRANSPORT',
  LODGING: 'LODGING',
  ENTERTAINMENT: 'ACTIVITIES',
  SHOPPING: 'SHOPPING',
  OTHER: 'OTHER',
};

export const getReceiptCategory = (kind: ReceiptKind | null): ExpenseCategory =>
  kind ? RECEIPT_KIND_CATEGORIES[kind] : 'FOOD';

/** A receipt's date as a trip day, when it falls on the trip or just around it. */
export function getReceiptDay(trip: TripSpace, date: string | null) {
  if (date === null) {
    return null;
  }
  const day = fromDateInputValue(date);
  if (day === undefined) {
    return null;
  }
  const dayCount = getDayCount(trip.startDate, trip.endDate);
  const offset = Math.round((day - trip.startDate) / 86_400_000);
  const isNearTrip =
    offset >= -MAX_DAYS_OUTSIDE_TRIP &&
    offset < dayCount + MAX_DAYS_OUTSIDE_TRIP;
  return isNearTrip ? offset : null;
}

export const MAX_RECEIPT_FILE_BYTES = 10 * 1024 * 1024;
const RECEIPT_FILE_EXTENSIONS = /\.(pdf|jpe?g|png|webp|heic|heif)$/i;

export const isReadableReceiptFile = (file: File) =>
  file.type.startsWith('image/') ||
  file.type === 'application/pdf' ||
  RECEIPT_FILE_EXTENSIONS.test(file.name);
