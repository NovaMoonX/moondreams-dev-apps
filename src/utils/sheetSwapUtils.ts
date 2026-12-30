const SWAP_MS = 250;
const SWAPPED_IN = 'data-swapped-in';

const lastTaken: { surface: HTMLElement | null; at: number } = {
  surface: null,
  at: 0,
};

const getDialog = (surface: HTMLElement) =>
  surface.closest<HTMLElement>('[role="dialog"]');

/** Remembers a sheet taken down while it was still up, for the one that may replace it. */
export const noteSheetTaken = (surface: HTMLElement) => {
  lastTaken.surface = surface;
  lastTaken.at = performance.now();
};

/** Marks a sheet that replaces one still up (a form opened from a sheet, and the way back), so it is drawn already up: nothing slides, fades or flashes. */
export const markSheetSwappedIn = (surface: HTMLElement) => {
  const isSwap =
    lastTaken.surface !== null &&
    !lastTaken.surface.isConnected &&
    performance.now() - lastTaken.at < SWAP_MS;
  lastTaken.surface = null;
  if (isSwap) getDialog(surface)?.setAttribute(SWAPPED_IN, 'true');
};

/** Lets a closing sheet, and one opened again before it leaves the page, move like any other. */
export const clearSheetSwap = (surface: HTMLElement) => {
  getDialog(surface)?.removeAttribute(SWAPPED_IN);
};
