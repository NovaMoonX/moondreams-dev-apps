import { ViewAnnotation, type ViewAnnotationRef } from '@maplibre/maplibre-react-native';
import {
  createContext,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';

// Android draws each map pin into the map as a picture of its view (MLRNPointAnnotation in
// @maplibre/maplibre-react-native 11), taken again only when the view's size changes. A photo that loads after that
// picture stays out of it, so Nova's pin was an empty circle though she had set a photo (Dec 25). The map library's own
// answer is ViewAnnotation's refresh(), "call this for example from Image#onLoad": each pin passes its annotation's
// refresh down here, and a photo inside the pin calls it once it has loaded (src/components/PersonPicture.tsx).
//
// An earlier try grew the pin by a pixel instead. On an emulator that drew every pin as a blank white disc (Mac check,
// Dec 25), so the picture is now only ever retaken through refresh().

const PinRefreshContext = createContext<(() => void) | null>(null);

/** Gives the pin inside it a way to have Android picture it again. */
export function PinRefreshProvider({ annotation, children }: { annotation: RefObject<ViewAnnotationRef | null>; children: ReactNode }) {
  const refresh = useCallback(() => {
    // Once now, and again a moment later, since an image can draw a frame after it reports loaded.
    requestAnimationFrame(() => annotation.current?.refresh());
    setTimeout(() => annotation.current?.refresh(), 300);
  }, [annotation]);
  // The first picture can also be taken before the pin's own views have drawn (in 0.1.4 your own pin showed as a plain
  // circle with no initial), so each pin is pictured again once just after it appears.
  useEffect(() => {
    const again = setTimeout(() => annotation.current?.refresh(), 500);
    return () => clearTimeout(again);
  }, [annotation]);
  const value = useMemo(() => refresh, [refresh]);
  return <PinRefreshContext.Provider value={value}>{children}</PinRefreshContext.Provider>;
}

/** The pin's refresh, or nothing outside a map pin (the list, the components screen). */
export function usePinRefresh(): () => void {
  const refresh = useContext(PinRefreshContext);
  return refresh ?? noop;
}

function noop() {}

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
  return (
    <ViewAnnotation ref={annotation} id={id} lngLat={lngLat} onPress={onPress}>
      <PinRefreshProvider annotation={annotation}>{children}</PinRefreshProvider>
    </ViewAnnotation>
  );
}
