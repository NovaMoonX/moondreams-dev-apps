import { createNewsStore, type NewsCard } from '@shared/whatsNew';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { APP_VERSION } from '@/constants/version';
import { WHATS_NEW } from '@/constants/whatsNew';
import { INTRO_SEEN_KEY } from '@/onboarding/introSeen';

// What this phone has seen of What's new (packages/shared/src/whatsNew.ts has the rules). Kept on the phone only:
// nothing about it is saved to the account (owner's pick, Dec 25).

export const news = createNewsStore({
  storage: AsyncStorage,
  key: 'waybi:news',
  usedBeforeKey: INTRO_SEEN_KEY,
  releases: WHATS_NEW,
  current: APP_VERSION,
  onError: (error) => console.warn("Waybi could not read or save which What's new was seen", error),
});

/** The small card to show on the map, or null. `isOnScreen` starts its 14 days. */
export function useNewsCard(isOnScreen: boolean): NewsCard | null {
  const card = useSyncExternalStore(news.subscribe, news.get);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') news.opened();
      else if (state === 'background') news.left();
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (card !== null && isOnScreen) news.shown();
  }, [card, isOnScreen]);
  return card;
}
