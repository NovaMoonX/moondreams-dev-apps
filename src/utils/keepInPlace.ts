import { flushSync } from 'react-dom';

const SCROLLER = '[data-subview-scroller]';

/** Runs a change that may add or remove content above an element, then scrolls the page, or the overlay it sits in, so the element stays where it was. */
export const keepInPlace = (
  find: () => Element | null,
  change: () => void,
): void => {
  const before = find()?.getBoundingClientRect().top;
  flushSync(change);
  const element = find();
  if (before === undefined || !element) return;
  (element.closest(SCROLLER) ?? window).scrollBy({
    top: element.getBoundingClientRect().top - before,
    behavior: 'instant',
  });
};

// An overlay covers the page, whose rows are still drawn under it.
const listDrawnRows = () =>
  [
    ...(
      [...document.querySelectorAll(SCROLLER)].at(-1) ?? document
    ).querySelectorAll('[data-item-id]'),
  ].filter((row) => row.getClientRects().length > 0);

// One item can be drawn twice (a to-do card above the list repeats it); the list's own row is the last.
const findRow = (id: string | null) =>
  listDrawnRows()
    .filter((row) => row.getAttribute('data-item-id') === id)
    .at(-1);

const findSeenRow = () => {
  const seen = listDrawnRows().filter((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return bottom > 0 && top < window.innerHeight;
  });
  return (
    seen.find((row) => row.querySelector('[aria-checked="true"]')) ?? seen[0]
  );
};

/** `keepInPlace` for a list whose rows carry `data-item-id`: holds the row given, or when none is, the first ticked one on screen, else the first on screen. */
export const keepRowInPlace = (
  rowId: string | null,
  change: () => void,
): void => {
  const held = (rowId !== null && findRow(rowId)) || findSeenRow();
  const id = held?.getAttribute('data-item-id') ?? null;
  keepInPlace(() => (held?.isConnected ? held : findRow(id)) ?? null, change);
};
