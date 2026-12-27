import { useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useState } from 'react';

// The one place Waybi uses `usePreventRemove` (the lint rule in eslint.config.js sends every screen here). The guard
// catches every way off the screen, the screen's own `router.replace` and a dispatched Back included, so while it is
// on, leaving again from inside its callback is caught again, and again: the screen never leaves and React stops with
// "Maximum update depth exceeded" (Start a circle, Mac emulator check on #1656). So a leave first turns the guard off,
// and only runs once a render has seen it off.

type Leave = { go: () => void };

/**
 * Asks before the screen is left while `guarded`. `ask` gets each blocked leave as `proceed`, to call once the person
 * says to go. Use the returned `leave` for the screen's own way out (after saving, say), so the guard lets it pass.
 */
export function useLeaveGuard(
  guarded: boolean,
  ask: (proceed: () => void) => void,
): (go: () => void) => void {
  const navigation = useNavigation();
  const [leaving, setLeaving] = useState<Leave | null>(null);

  usePreventRemove(guarded && leaving === null, ({ data }) =>
    ask(() => setLeaving({ go: () => navigation.dispatch(data.action) })),
  );

  useEffect(() => {
    leaving?.go();
  }, [leaving]);

  return (go) => setLeaving({ go });
}
