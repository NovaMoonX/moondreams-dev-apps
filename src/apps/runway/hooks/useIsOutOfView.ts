import { useCallback, useState } from 'react';

/** Whether less than half of the element given the ref shows above the bottom bar; false until it has been looked at. */
export function useIsOutOfView() {
  const [isOut, setIsOut] = useState(false);
  const ref = useCallback((node: HTMLElement | null) => {
    if (node === null) return;
    const state: { observer: IntersectionObserver | null } = { observer: null };
    const watch = () => {
      const covered =
        document.querySelector<HTMLElement>('[data-bottom-bar]')
          ?.offsetHeight ?? 0;
      state.observer?.disconnect();
      state.observer = new IntersectionObserver(
        ([entry]) => setIsOut(entry.intersectionRatio < 0.5),
        // One pixel more than the bar: at exactly half, the middle of the element is already under it.
        { threshold: 0.5, rootMargin: `0px 0px -${covered + 1}px 0px` },
      );
      state.observer.observe(node);
    };
    watch();
    window.addEventListener('resize', watch);
    return () => {
      window.removeEventListener('resize', watch);
      state.observer?.disconnect();
    };
  }, []);
  return [ref, isOut] as const;
}
