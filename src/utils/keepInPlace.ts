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

const listDrawnRows = () =>
  [...document.querySelectorAll('[data-item-id]')].filter(
    (row) => row.getClientRects().length > 0,
  );

// One item can be drawn twice (a to-do card above the list repeats it); the list's own row is the last.
const findRow = (id: string | null) =>
  listDrawnRows()
    .filter((row) => row.getAttribute('data-item-id') === id)
    .at(-1);

/** `keepInPlace` for a list whose rows carry `data-item-id`: holds the row given, or the first one on screen when none is. */
export const keepRowInPlace = (
  rowId: string | null,
  change: () => void,
): void => {
  const held =
    (rowId !== null && findRow(rowId)) ||
    listDrawnRows().find((row) => row.getBoundingClientRect().bottom > 0);
  const id = held?.getAttribute('data-item-id') ?? null;
  keepInPlace(() => (held?.isConnected ? held : findRow(id)) ?? null, change);
};
