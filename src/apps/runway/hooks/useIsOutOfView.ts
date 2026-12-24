import { useCallback, useState } from 'react';

/** Whether less than half of the element given the ref is in the viewport; false until it has been looked at. */
export function useIsOutOfView() {
  const [isOut, setIsOut] = useState(false);
  const ref = useCallback((node: HTMLElement | null) => {
    if (node === null) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsOut(entry.intersectionRatio < 0.5),
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, isOut] as const;
}
