// Every automatic write this app's pages and hooks start (an effect, a listener, a timer): see docs/conventions/cloud-functions.md.
export const DEVICE_WRITES: {
  file: string;
  hook: string;
  write: string;
  reason: string;
}[] = [
  {
    file: 'hooks/useJoinFromInvites.ts',
    hook: 'useJoinFromInvites',
    write: 'cancelInvite',
    reason:
      'known gap: a stale invitation is removed only when its person opens the app',
  },
  {
    file: 'hooks/useJoinFromInvites.ts',
    hook: 'useJoinFromInvites',
    write: 'joinSale',
    reason:
      'known gap: an invited person joins the sale only when they open the app, so the sale does not list them until then',
  },
  {
    file: 'hooks/useSaleTimeZoneBackfill.ts',
    hook: 'useSaleTimeZoneBackfill',
    write: 'backfillSaleTimeZone',
    reason:
      "device fact: the seller's own time zone, known only to their device",
  },
];
