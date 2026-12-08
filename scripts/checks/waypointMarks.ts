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
  linkPreview: null,
  markEmoji: null,
  showPhotoOnRoute: null,
  isPlaceholder: null,
  ...fields,
});

const photo = { title: 't', description: null, imageUrl: 'https://example.com/a.jpg', siteName: null, fetchedAt: 1 } as MarkableEvent['linkPreview'];

assert.equal(getDefaultEventMark(event({ title: 'Camelback hike' })), Mountain);
assert.equal(getDefaultEventMark(event({ title: 'Exploring downtown' })), Footprints);
assert.equal(getDefaultEventMark(event({ title: 'Sunrise coffee', eventType: 'DINING' })), Coffee);
assert.equal(getDefaultEventMark(event({ title: 'Dinner', eventType: 'DINING', eventDetails: { mealType: 'DINNER', cuisines: [] } })), UtensilsCrossed);
assert.equal(getDefaultEventMark(event({ title: 'Dinner', eventType: 'DINING' })), UtensilsCrossed);
assert.equal(getDefaultEventMark(event({ title: 'Brunch at the Gas Station Cafe' })), Coffee);

assert.deepEqual(getEventMarkView(event({ isPlaceholder: true, markEmoji: '🥾', linkPreview: photo })), { kind: 'dashed' });
assert.deepEqual(getEventMarkView(event({ linkPreview: photo, markEmoji: '🥾' })), { kind: 'photo', url: 'https://example.com/a.jpg' });
assert.deepEqual(getEventMarkView(event({ linkPreview: photo, markEmoji: '🥾', showPhotoOnRoute: false })), { kind: 'emoji', emoji: '🥾' });
assert.deepEqual(getEventMarkView(event({ markEmoji: '🥾' })), { kind: 'emoji', emoji: '🥾' });
assert.equal(getEventMarkView(event({ markEmoji: '🦄' })).kind, 'icon');
assert.equal(getEventMarkView(event({ linkPreview: photo, showPhotoOnRoute: false })).kind, 'icon');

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
