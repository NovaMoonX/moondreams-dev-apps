import {
  Armchair,
  Coffee,
  Footprints,
  Fuel,
  Landmark,
  Mountain,
  Music,
  Navigation,
  Pin,
  Route,
  Popcorn,
  Sandwich,
  ShoppingBag,
  ShoppingCart,
  Ticket,
  Trophy,
  UtensilsCrossed,
  Waves,
  type LucideIcon,
} from 'lucide-react';

import {
  EVENT_MARK_EMOJI,
  EVENT_MARK_SUGGESTIONS,
  type EventMarkCategoryId,
} from '@apps/waypoint/constants';
import type { MealType, TimelineEvent } from '@apps/waypoint/types';
import { getEventLinkImage, readEventLinks } from '@apps/waypoint/utils/eventLinks';

export type MarkableEvent = Pick<
  TimelineEvent,
  'title' | 'eventType' | 'eventDetails' | 'place' | 'links' | 'linkUrl' | 'linkPreview' | 'linkKind' | 'markEmoji' | 'showPhotoOnRoute' | 'isPlaceholder'
>;

export type EventMarkView =
  | { kind: 'dashed' }
  | { kind: 'photo'; url: string }
  | { kind: 'emoji'; emoji: string }
  | { kind: 'icon'; Icon: LucideIcon };

const WORD_ICONS: { words: string[]; Icon: LucideIcon }[] = [
  { words: ['coffee', 'café', 'cafe'], Icon: Coffee },
  { words: ['walk', 'wander', 'stroll', 'exploring'], Icon: Footprints },
  { words: ['hike', 'hiking', 'trail'], Icon: Mountain },
  { words: ['museum', 'gallery'], Icon: Landmark },
  { words: ['beach', 'pool', 'swim'], Icon: Waves },
  { words: ['game', 'stadium', 'spring training'], Icon: Trophy },
  { words: ['show', 'concert', 'theatre', 'theater'], Icon: Music },
  { words: ['groceries', 'grocery', 'market', 'costco'], Icon: ShoppingCart },
  { words: ['gas'], Icon: Fuel },
];

const MEAL_ICONS: Record<MealType, LucideIcon> = {
  BREAKFAST: Coffee,
  LUNCH: Sandwich,
  DINNER: UtensilsCrossed,
  SNACK: Popcorn,
};

const KIND_ICONS: Record<TimelineEvent['eventType'], LucideIcon> = {
  ACTIVITY: Ticket,
  DINING: UtensilsCrossed,
  ERRAND: ShoppingBag,
  FREE_TIME: Armchair,
  TRAVEL: Navigation,
  OTHER: Pin,
  OUTING: Route,
};

const CHOSEN_EMOJI = new Set<string>(EVENT_MARK_EMOJI.flatMap(({ emojis }) => emojis));

// Padded so a whole word or phrase is found by a plain `includes`.
const toPaddedWords = (event: MarkableEvent) =>
  ` ${(`${event.title} ${(event.place?.primaryType ?? '').replace(/_/g, ' ')}`.toLowerCase().match(/\p{L}+/gu) ?? []).join(' ')} `;

const hasWord = (padded: string, words: readonly string[]) => words.some((word) => padded.includes(` ${word} `));

export const getEventPhoto = (event: MarkableEvent): string | null =>
  getEventLinkImage(readEventLinks(event)) ?? event.place?.photoUrl ?? null;

export function getDefaultEventMark(event: MarkableEvent): LucideIcon {
  const padded = toPaddedWords(event);
  const byWords = WORD_ICONS.find(({ words }) => hasWord(padded, words));
  if (byWords) return byWords.Icon;
  if (event.eventType === 'DINING') {
    const meal = event.eventDetails && 'mealType' in event.eventDetails ? event.eventDetails.mealType : null;
    return meal ? MEAL_ICONS[meal] : KIND_ICONS.DINING;
  }
  return KIND_ICONS[event.eventType];
}

export function getMarkSuggestions(event: MarkableEvent): string[] {
  const padded = toPaddedWords(event);
  return Array.from(
    new Set(EVENT_MARK_SUGGESTIONS.filter(({ words }) => hasWord(padded, words)).flatMap(({ emojis }) => emojis)),
  );
}

export function getMarkCategory(event: MarkableEvent): EventMarkCategoryId {
  const chosen = EVENT_MARK_EMOJI.find(({ emojis }) => (emojis as readonly string[]).includes(event.markEmoji ?? ''));
  if (chosen) return chosen.id;
  if (event.eventType === 'DINING') return 'FOOD';
  if (event.eventType === 'TRAVEL') return 'GETTING_AROUND';
  if (event.eventType === 'ERRAND') return 'ERRANDS';
  if (event.eventType === 'FREE_TIME') return 'REST';
  if (event.eventType === 'ACTIVITY') {
    const icon = getDefaultEventMark(event);
    return icon === Mountain || icon === Footprints || icon === Waves ? 'OUTDOORS' : 'CULTURE';
  }
  return 'CULTURE';
}

export function getEventMarkView(event: MarkableEvent): EventMarkView {
  if (event.isPlaceholder === true) return { kind: 'dashed' };
  const url = getEventPhoto(event);
  if (url !== null && event.showPhotoOnRoute !== false) return { kind: 'photo', url };
  const emoji = event.markEmoji ?? null;
  if (emoji !== null && CHOSEN_EMOJI.has(emoji)) return { kind: 'emoji', emoji };
  return { kind: 'icon', Icon: getDefaultEventMark(event) };
}
