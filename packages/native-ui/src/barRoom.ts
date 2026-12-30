/** Android's three buttons take 48 points at the bottom, though some phones report as little as 31. A gesture line is 24. */
const BUTTONS_FROM = 30;

/**
 * The room a screen leaves empty for Android's three buttons, so nothing shows faintly behind them while it scrolls
 * (Dec 28: What's sent, on a OnePlus 12). 0 for a gesture line, which content may pass under. No imports, so checks run it.
 */
export const buttonsRoom = (os: string, bottomInset: number): number =>
  os === 'android' && bottomInset >= BUTTONS_FROM ? bottomInset : 0;
