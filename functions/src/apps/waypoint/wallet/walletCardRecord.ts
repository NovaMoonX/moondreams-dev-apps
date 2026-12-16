import { createHash } from 'node:crypto';

import type { DocumentData, Firestore } from 'firebase-admin/firestore';

import type { WalletCard } from '../../../wallet/types.js';
import {
  buildTripCard,
  buildVoidedCard,
  UPDATED_LABEL,
  type WatchedEvent,
} from './buildTripCard.js';
import { readTripCardInput } from './readTripCardInput.js';
import { getTripLink } from '../tripPushes.js';

const DAY_MS = 86_400_000;
const APP_ORIGIN = 'https://apps.moondreams.dev';
export const VOIDED_TRAILING_DAYS = 7;

/** A card's server-only record, as the service and the refresher read it. */
export interface StoredCard {
  cardId: string;
  tripId: string;
  uid: string;
  serial: string;
  updatedAt: number;
  lastMessage: string | null;
  cardHash: string | null;
  nextChangeAt: number | null;
  expiresAt: number | null;
  dirtySince: number | null;
  lastEditAt: number | null;
  messageDay: string | null;
  messagesSent: number;
  voidedAt: number | null;
  watched: WatchedEvent[];
}

const readNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const readString = (value: unknown) =>
  typeof value === 'string' && value !== '' ? value : null;

const readWatched = (value: unknown): WatchedEvent[] =>
  Array.isArray(value)
    ? value.flatMap((entry: DocumentData) =>
        typeof entry?.eventId === 'string' &&
        typeof entry.title === 'string' &&
        typeof entry.when === 'string' &&
        typeof entry.dayIndex === 'number' &&
        typeof entry.dayWord === 'string'
          ? [
              {
                eventId: entry.eventId,
                title: entry.title,
                when: entry.when,
                dayIndex: entry.dayIndex,
                dayWord: entry.dayWord,
                place: readString(entry.place),
              },
            ]
          : [],
      )
    : [];

/** A card record, or `null` for one with no Apple pass. */
export function readStoredCard(
  cardId: string,
  data: DocumentData,
): StoredCard | null {
  const serial = readString(data.apple?.serial);
  const tripId = readString(data.tripId);
  const uid = readString(data.uid);
  if (serial === null || tripId === null || uid === null) return null;
  return {
    cardId,
    tripId,
    uid,
    serial,
    updatedAt: readNumber(data.apple.updatedAt) ?? 0,
    lastMessage: readString(data.apple.lastMessage),
    cardHash: readString(data.cardHash),
    nextChangeAt: readNumber(data.nextChangeAt),
    expiresAt: readNumber(data.expiresAt),
    dirtySince: readNumber(data.dirtySince),
    lastEditAt: readNumber(data.lastEditAt),
    messageDay: readString(data.messageDay),
    messagesSent: readNumber(data.messagesSent) ?? 0,
    voidedAt: readNumber(data.voidedAt),
    watched: readWatched(data.watched),
  };
}

export interface CardForRecord {
  card: WalletCard;
  watched: WatchedEvent[];
  /** When the next thing for the person starts, for the pass's relevant time. */
  nextItemAt: number | null;
  timezone: string;
  isVoided: boolean;
}

/** What one record's card says now: the person's own card, or the voided one once the card is voided, the person has left or the trip is gone. */
export async function buildCardForRecord(
  db: Firestore,
  stored: Pick<StoredCard, 'tripId' | 'uid' | 'voidedAt'>,
  now: number,
): Promise<CardForRecord> {
  const voided = async (): Promise<CardForRecord> => {
    const trip = (
      await db.doc(`apps/waypoint/trips/${stored.tripId}`).get()
    ).data();
    return {
      card: buildVoidedCard(
        readString(trip?.title) ?? 'Waypoint trip',
        (stored.voidedAt ?? now) + VOIDED_TRAILING_DAYS * DAY_MS,
        `${APP_ORIGIN}${getTripLink(stored.tripId)}`,
      ),
      watched: [],
      nextItemAt: null,
      timezone: 'UTC',
      isVoided: true,
    };
  };
  if (stored.voidedAt !== null) return voided();
  const input = await readTripCardInput(db, stored.tripId);
  if (input === null || !input.trip.memberUids.includes(stored.uid)) {
    return voided();
  }
  const built = buildTripCard(input, stored.uid, now);
  return {
    card: built.card,
    watched: built.watched,
    nextItemAt: built.nextItemAt,
    timezone: input.trip.timezone,
    isVoided: false,
  };
}

/** A fingerprint of what a card shows and says, without the "Updated" time that changes on every build. */
export const hashCard = (parts: {
  card: WalletCard;
  watched: WatchedEvent[];
  isVoided: boolean;
  lastMessage: string | null;
}) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        ...parts,
        card: {
          ...parts.card,
          details: parts.card.details.filter(
            (detail) => detail.label !== UPDATED_LABEL,
          ),
        },
      }),
    )
    .digest('hex');
