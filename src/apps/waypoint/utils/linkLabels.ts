import { EVENT_LINK_KIND_LABELS } from '@/apps/waypoint/constants';
import type { EventLinkKind } from '@/apps/waypoint/types';
import { getWebLinkHost } from '@/utils/urlUtils';

const KIND_SITES: { kind: EventLinkKind; sites: string[] }[] = [
  { kind: 'RESERVATION', sites: ['opentable', 'resy.com', 'exploretock.com', 'tock.com'] },
  { kind: 'TICKETS', sites: ['ticketmaster', 'eventbrite', 'axs.com', 'stubhub', 'seatgeek'] },
  { kind: 'BOOKING', sites: ['airbnb', 'vrbo.com', 'booking.com', 'expedia'] },
];

const isOnSite = (host: string, site: string) =>
  site.includes('.')
    ? host === site || host.endsWith(`.${site}`)
    : host.split('.').includes(site);

/** True for a Google Maps address, which names a place rather than a page to keep. */
export function isGoogleMapsLink(url: string) {
  const host = getWebLinkHost(url);
  if (host === null) return false;
  const path = new URL(url.includes('://') ? url : `https://${url}`).pathname;
  return (
    host.startsWith('maps.google.') ||
    host === 'maps.app.goo.gl' ||
    (host === 'goo.gl' && path.startsWith('/maps')) ||
    (/^(.+\.)?google\.[a-z.]+$/.test(host) && path.startsWith('/maps'))
  );
}

/** The kind and label a pasted address gets, from its site; the first plain link is the Website, later ones their site's name. */
export function labelLink(url: string, existingKinds: EventLinkKind[]): { kind: EventLinkKind; label: string } {
  const host = getWebLinkHost(url) ?? '';
  const known = KIND_SITES.find(({ sites }) => sites.some((site) => isOnSite(host, site)));
  if (known) return { kind: known.kind, label: EVENT_LINK_KIND_LABELS[known.kind] };
  if (/menu/i.test(url)) return { kind: 'MENU', label: EVENT_LINK_KIND_LABELS.MENU };
  if (!existingKinds.includes('WEBSITE')) return { kind: 'WEBSITE', label: EVENT_LINK_KIND_LABELS.WEBSITE };
  return { kind: 'OTHER', label: host || EVENT_LINK_KIND_LABELS.OTHER };
}
