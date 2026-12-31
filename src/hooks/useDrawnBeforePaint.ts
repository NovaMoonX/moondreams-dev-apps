import { useCallback, useLayoutEffect, useReducer } from 'react';

/** Draws Dreamer UI's drawer or modal in the same frame its caller mounts: the library opens from an effect that runs after a paint, and asking for a render here runs that effect first, so one sheet replacing another never shows a frame of bare page. */
export const useDrawnBeforePaint = (isShown: boolean) => {
  const [, countUp] = useReducer((count: number) => count + 1, 0);
  const draw = useCallback(() => countUp(), []);
  useLayoutEffect(draw, [draw, isShown]);
};
