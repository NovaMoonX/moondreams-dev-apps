import { ViewAnnotation, type ViewAnnotationRef } from '@maplibre/maplibre-react-native';
import {
  createContext,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import { remakeAfterLoad } from '@/live/liveDot';

// Android draws each map pin into the map as a picture of its view (MLRNPointAnnotation in
// @maplibre/maplibre-react-native 11), taken again only when the view's size changes. A photo that loads after that
// picture stays out of it, so Nova's pin was an empty circle though she had set a photo (Dec 25). The map library's own
// answer is ViewAnnotation's refresh(), "call this for example from Image#onLoad": each pin passes its annotation's
// refresh down here, and a photo inside the pin calls it once it has loaded (src/components/PersonPicture.tsx).
//
// An earlier try grew the pin by a pixel instead. On an emulator that drew every pin as a blank white disc (Mac check,
// Dec 25), so the picture is now only ever retaken through refresh().

const PinRefreshContext = createContext<(() => void) | null>(null);
/** The same picture-again, without making the pin again: for words inside a pin that change while it's on show. */
const PinRedrawContext = createContext<(() => void) | null>(null);

/** Gives the pin inside it a way to have Android picture it again. */
export function PinRefreshProvider({
  annotation,
  onLoaded,
  children,
}: {
  annotation: RefObject<ViewAnnotationRef | null>;
  /** Called with each refresh a picture inside asks for, so the pin can be made again once (`usePinRemake`). */
  onLoaded?: () => void;
  children: ReactNode;
}) {
  // Pins are made again often (usePinRemake), so a refresh still waiting when this one goes is cancelled with it.
  const waiting = useRef<{ frames: number[]; timers: ReturnType<typeof setTimeout>[] }>({ frames: [], timers: [] });
  useEffect(
    () => () => {
      waiting.current.frames.forEach(cancelAnimationFrame);
      waiting.current.timers.forEach(clearTimeout);
    },
    [],
  );
  const redraw = useCallback(() => {
    // Once now, and again a moment later, since an image can draw a frame after it reports loaded.
    waiting.current.frames = [...waiting.current.frames.slice(-4), requestAnimationFrame(() => annotation.current?.refresh())];
    waiting.current.timers = [...waiting.current.timers.slice(-4), setTimeout(() => annotation.current?.refresh(), 300)];
  }, [annotation]);
  const refresh = useCallback(() => {
    redraw();
    onLoaded?.();
  }, [redraw, onLoaded]);
  // The first picture can also be taken before the pin's own views have drawn (in 0.1.4 your own pin showed as a plain
  // circle with no initial), so each pin is pictured again once just after it appears.
  useEffect(() => {
    const again = setTimeout(() => annotation.current?.refresh(), 500);
    return () => clearTimeout(again);
  }, [annotation]);
  return (
    <PinRefreshContext.Provider value={refresh}>
      <PinRedrawContext.Provider value={redraw}>{children}</PinRedrawContext.Provider>
    </PinRefreshContext.Provider>
  );
}

/** The pin's refresh, or nothing outside a map pin (the list, the components screen). */
export function usePinRefresh(): () => void {
  const refresh = useContext(PinRefreshContext);
  return refresh ?? noop;
}

/** Pictures the pin again after its words change, or nothing outside a map pin. */
export function usePinRedraw(): () => void {
  const redraw = useContext(PinRedrawContext);
  return redraw ?? noop;
}

function noop() {}

/** How long after a photo in a pin loads before the pin is made again with it. */
export const REMAKE_AFTER_MS = 300;

/**
 * Makes a pin again once, a moment after the first photo inside it has loaded, so its picture is taken with the photo
 * already drawn. A refresh alone wasn't sure: your own pin kept its initial in #2019's pictures when the photo was ready
 * before the pin was made. `again` resets it for a pin made again for a new look.
 */
export function usePinRemake(again?: string) {
  const [round, setRound] = useState(0);
  const remade = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    remade.current = false;
  }, [again]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const onLoaded = useCallback(() => {
    const step = remakeAfterLoad(remade.current);
    remade.current = step.remade;
    if (!step.remake) return;
    timer.current = setTimeout(() => setRound((count) => count + 1), REMAKE_AFTER_MS);
  }, []);
  return { round, onLoaded };
}

/** A map pin that can be pictured again: a ViewAnnotation with its refresh passed to the pin inside it. */
export function RefreshingPin({
  id,
  lngLat,
  onPress,
  children,
}: {
  id: string;
  lngLat: [number, number];
  onPress?: () => void;
  children: ReactElement;
}) {
  const annotation = useRef<ViewAnnotationRef | null>(null);
  const { round, onLoaded } = usePinRemake();
  return (
    <ViewAnnotation ref={annotation} key={round} id={id} lngLat={lngLat} onPress={onPress}>
      <PinRefreshProvider annotation={annotation} onLoaded={onLoaded}>
        {children}
      </PinRefreshProvider>
    </ViewAnnotation>
  );
}
