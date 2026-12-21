// Generated from src/lib/wallet/walletCard.ts by scripts/checks/serverCopies.ts. Do not edit; run npm run connections:vendor.
/** One line on a wallet card: a short label over its value. */
export interface WalletLine {
  label: string;
  value: string;
}

/** A detail row on a card's back or details screen; `url` makes it tappable. */
export interface WalletDetail {
  label: string;
  value: string;
  url: string | null;
}

/** A wallet card every wallet can show: each wallet's builder only maps these fields, never adds its own. */
export interface WalletCard {
  header: { title: string; subtitle: string | null };
  main: WalletLine;
  lines: [WalletLine | null, WalletLine | null];
  details: WalletDetail[];
  link: string;
  startsAt: number;
  expiresAt: number;
  nextChangeAt: number | null;
  changeMessage: string | null;
}

export type WalletKind = 'APPLE' | 'GOOGLE';

/** `READY`: `downloadUrl` adds the card; `NOT_SET_UP`: the wallet's keys aren't configured; `NOT_AVAILABLE`: that wallet isn't offered yet. */
export type WalletCardStatus = 'READY' | 'NOT_SET_UP' | 'NOT_AVAILABLE';

export interface WalletCardResponse {
  card: WalletCard;
  status: WalletCardStatus;
  downloadUrl: string | null;
}

/** `PREVIEW` reads the card and the status a wallet would have and writes nothing; `ADD` also makes the download. */
export type WalletCardIntent = 'PREVIEW' | 'ADD';

export interface WalletCardRequest {
  tripId: string;
  wallet: WalletKind;
  intent: WalletCardIntent;
}
