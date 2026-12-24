import { useCallback, useState } from 'react';

/** Whether no pixel of the element given the ref is in the viewport; false until it has been looked at. */
export function useIsOutOfView() {
  const [isOut, setIsOut] = useState(false);
  const ref = useCallback((node: HTMLElement | null) => {
    if (node === null) return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsOut(!entry.isIntersecting),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, isOut] as const;
}
