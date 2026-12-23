import type { Freshness } from '@/data/freshness';

/**
 * The key a person's pin is made under. Android draws each pin into the map's style as a picture of its view and takes
 * that picture again only when the view's size changes, so a pin whose look changes at the same size (the dashed amber
 * ring turning gray past 3 hours, "?" turning into an initial once the name loads, a light/dark switch) would keep its
 * old picture. Each of those is in the key, so the pin is made again with its new look.
 */
export function pinKey({
  uid,
  scheme,
  freshness,
  name,
}: {
  uid: string;
  scheme: string;
  freshness: Freshness;
  name: string | null;
}): string {
  return `${uid}:${scheme}:${freshness}:${(name?.trim()[0] ?? '?').toUpperCase()}`;
}
