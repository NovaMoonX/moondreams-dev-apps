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
/** Edits this far apart or closer are sent as one update. */
export const SETTLE_MS = 2 * 60_000;
/** The Google Wallet class every Waypoint card's object belongs to, after the issuer id. */
export const GOOGLE_CLASS_SUFFIX = 'waypoint_trip';

/** A card's server-only record, as the service and the refresher read it. */
export interface StoredCard {
  cardId: string;
  tripId: string;
  uid: string;
  /** `null` for a card with no Apple pass. */
  serial: string | null;
  updatedAt: number;
  lastMessage: string | null;
  /** `pendingSince` and `pendingMessage` are what Google Wallet has yet to be told. */
  google: {
    objectId: string;
    pendingSince: number | null;
    pendingMessage: { id: string; text: string } | null;
  } | null;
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

const readPendingMessage = (value: DocumentData | null | undefined) => {
  const id = readString(value?.id);
  const text = readString(value?.text);
  return id === null || text === null ? null : { id, text };
};

/** A card record, or `null` for one with neither an Apple pass nor a Google object. */
export function readStoredCard(
  cardId: string,
  data: DocumentData,
): StoredCard | null {
  const serial = readString(data.apple?.serial);
  const objectId = readString(data.google?.objectId);
  const tripId = readString(data.tripId);
  const uid = readString(data.uid);
  if (
    (serial === null && objectId === null) ||
    tripId === null ||
    uid === null
  ) {
    return null;
  }
  return {
    cardId,
    tripId,
    uid,
    serial,
    updatedAt: readNumber(data.apple?.updatedAt) ?? 0,
    lastMessage:
      readString(data.lastMessage) ?? readString(data.apple?.lastMessage),
    google:
      objectId === null
        ? null
        : {
            objectId,
            pendingSince: readNumber(data.google?.pendingSince),
            pendingMessage: readPendingMessage(data.google?.pendingMessage),
          },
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

/** What an add writes for the card's hash, snapshot and message: another wallet's pass still has to see the previous ones, so then the card is only marked for the next run. */
export function addedCardState(options: {
  previous: DocumentData | undefined;
  fresh: {
    cardHash: string;
    watched: WatchedEvent[];
    lastMessage: string | null;
    nextChangeAt: number | null;
  };
  hasOtherWallet: boolean;
  now: number;
}) {
  const { previous, fresh, hasOtherWallet, now } = options;
  if (!hasOtherWallet) {
    return { ...fresh, dirtySince: previous?.dirtySince ?? null };
  }
  const previousHash = readString(previous?.cardHash);
  return {
    cardHash: previousHash ?? fresh.cardHash,
    watched: previous?.watched ?? fresh.watched,
    lastMessage: previous?.lastMessage ?? previous?.apple?.lastMessage ?? null,
    nextChangeAt: previous?.nextChangeAt ?? fresh.nextChangeAt,
    dirtySince:
      fresh.cardHash !== previous?.cardHash
        ? (previous?.dirtySince ?? now - SETTLE_MS)
        : (previous?.dirtySince ?? null),
  };
}
