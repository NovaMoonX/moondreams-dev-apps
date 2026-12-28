/** Away this long, coming back is a new visit, as for What's new (packages/shared/src/whatsNew.ts NEW_VISIT_MS). */
export const NEW_VISIT_MS = 10 * 60 * 1000;

/**
 * Keeps a card back for the rest of a visit: the person came for something else, such as an invite, or was just asked
 * something bigger. Ends only once they've really been away since. The clock is passed in so a plain check can run it.
 */
export function createHold(now: () => number = Date.now) {
  let heldAtMs: number | null = null;
  let leftAtMs: number | null = null;
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach((listener) => listener());
  return {
    isHeld: () => heldAtMs !== null,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    hold() {
      heldAtMs = now();
      tell();
    },
    left() {
      leftAtMs = now();
    },
    opened() {
      if (heldAtMs === null || leftAtMs === null || leftAtMs <= heldAtMs || now() - leftAtMs < NEW_VISIT_MS) return;
      heldAtMs = null;
      tell();
    },
  };
}
