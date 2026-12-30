import { flushSync } from 'react-dom';

/** Runs a change that may add or remove content above an element, then scrolls the page so the element stays where it was. Page scroll only. */
export const keepInPlace = (
  find: () => Element | null,
  change: () => void,
): void => {
  const before = find()?.getBoundingClientRect().top;
  flushSync(change);
  const after = find()?.getBoundingClientRect().top;
  if (before === undefined || after === undefined) return;
  window.scrollBy({ top: after - before, behavior: 'instant' });
};
