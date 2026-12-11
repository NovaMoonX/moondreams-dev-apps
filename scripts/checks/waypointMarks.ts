// Run with `npm run check:waypoint-marks`: which mark an event wears, and the words that pick its default icon and suggested emoji.
import assert from 'node:assert/strict';

import { Coffee, Footprints, Mountain, UtensilsCrossed } from 'lucide-react';

import {
  getDefaultEventMark,
  getEventMarkView,
  getMarkCategory,
  getMarkSuggestions,
  type MarkableEvent,
} from '../../src/apps/waypoint/utils/eventMark.ts';

const event = (fields: Partial<MarkableEvent>): MarkableEvent => ({
  title: 'Something',
  eventType: 'ACTIVITY',
  eventDetails: null,
  place: null,
  links: [],
  linkUrl: null,
  linkPreview: null,
  linkKind: null,
  markEmoji: null,
  showPhotoOnRoute: null,
  isPlaceholder: null,
  ...fields,
});

const photo = { title: 't', description: null, imageUrl: 'https://example.com/a.jpg', siteName: null, fetchedAt: 1 } as MarkableEvent['linkPreview'];

const linked = { linkUrl: 'https://example.com', linkPreview: photo };

assert.equal(getDefaultEventMark(event({ title: 'Camelback hike' })), Mountain);
assert.equal(getDefaultEventMark(event({ title: 'Exploring downtown' })), Footprints);
assert.equal(getDefaultEventMark(event({ title: 'Sunrise coffee', eventType: 'DINING' })), Coffee);
assert.equal(getDefaultEventMark(event({ title: 'Dinner', eventType: 'DINING', eventDetails: { mealType: 'DINNER', cuisines: [] } })), UtensilsCrossed);
assert.equal(getDefaultEventMark(event({ title: 'Dinner', eventType: 'DINING' })), UtensilsCrossed);
assert.equal(getDefaultEventMark(event({ title: 'Brunch at the Gas Station Cafe' })), Coffee);

assert.deepEqual(getEventMarkView(event({ isPlaceholder: true, markEmoji: '🥾', ...linked })), { kind: 'dashed' });
assert.deepEqual(getEventMarkView(event({ ...linked, markEmoji: '🥾' })), { kind: 'photo', url: 'https://example.com/a.jpg' });
assert.deepEqual(getEventMarkView(event({ ...linked, markEmoji: '🥾', showPhotoOnRoute: false })), { kind: 'emoji', emoji: '🥾' });
assert.deepEqual(
  getEventMarkView(event({ links: [{ id: 'l', url: 'https://example.com', label: 'Website', kind: 'WEBSITE', preview: photo, isFromGoogleMaps: false }], markEmoji: '🥾' })),
  { kind: 'photo', url: 'https://example.com/a.jpg' },
);
assert.deepEqual(getEventMarkView(event({ markEmoji: '🥾' })), { kind: 'emoji', emoji: '🥾' });
assert.equal(getEventMarkView(event({ markEmoji: '🦄' })).kind, 'icon');
assert.equal(getEventMarkView(event({ ...linked, showPhotoOnRoute: false })).kind, 'icon');

assert.deepEqual(getMarkSuggestions(event({ title: 'Camelback hike' })), ['🥾', '⛰️', '🌵']);
assert.deepEqual(getMarkSuggestions(event({ title: 'Brunch with Sam' })), ['☕', '🥐', '🥞']);
assert.deepEqual(getMarkSuggestions(event({ title: 'Cubs spring training' })), ['⚾']);
assert.deepEqual(getMarkSuggestions(event({ title: 'Nap' })), []);
assert.deepEqual(getMarkSuggestions(event({ title: 'Sunrise kayak on Lake Crescent' })), ['🛶', '🌅']);

assert.equal(getMarkCategory(event({ title: 'Camelback hike' })), 'OUTDOORS');
assert.equal(getMarkCategory(event({ title: 'Botanical garden' })), 'CULTURE');
assert.equal(getMarkCategory(event({ eventType: 'DINING' })), 'FOOD');
assert.equal(getMarkCategory(event({ eventType: 'TRAVEL' })), 'GETTING_AROUND');
assert.equal(getMarkCategory(event({ title: 'Sunrise kayak', markEmoji: '🛶' })), 'OUTDOORS');
assert.equal(getMarkCategory(event({ eventType: 'DINING', markEmoji: '🎂' })), 'REST');

console.log('waypoint-marks: ok');
