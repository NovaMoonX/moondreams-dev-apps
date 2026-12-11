import { EVENT_LINK_KIND_LABELS, EVENT_LINK_LABEL_MAX, EVENT_LINK_LIMIT } from '@/apps/waypoint/constants';
import type { EventLink, EventLinkKind, TimelineEvent } from '@/apps/waypoint/types';
import { labelLink } from '@/apps/waypoint/utils/linkLabels';
import type { LinkPreview } from '@/lib/linkMetadata/types';
import { generateUuid } from '@/utils';
import { isValidHttpUrl } from '@/utils/urlUtils';

type LinkFields = Partial<Pick<TimelineEvent, 'links' | 'linkUrl' | 'linkPreview' | 'linkKind'>>;

/** An event's links in order: `links` when it has any, else one built from the old single link. */
export function readEventLinks(event: LinkFields): EventLink[] {
  if (Array.isArray(event.links) && event.links.length > 0) return event.links;
  const url = event.linkUrl?.trim();
  if (!url) return [];
  const kind = event.linkKind ?? 'WEBSITE';
  return [
    {
      id: `legacy-${url}`,
      url,
      label: EVENT_LINK_KIND_LABELS[kind],
      kind,
      preview: event.linkPreview ?? null,
      isFromGoogleMaps: false,
    },
  ];
}

/** A new link labelled from its address, after the links already there. */
export function createEventLink(
  url: string,
  existing: EventLink[],
  options: { preview?: LinkPreview | null; kind?: EventLinkKind | null; isFromGoogleMaps?: boolean } = {},
): EventLink {
  const labelled = labelLink(url, existing.map((link) => link.kind));
  const kind = options.kind ?? labelled.kind;
  return {
    id: generateUuid(),
    url: url.trim(),
    label: options.kind ? EVENT_LINK_KIND_LABELS[options.kind] : labelled.label,
    kind,
    preview: options.preview ?? null,
    isFromGoogleMaps: options.isFromGoogleMaps ?? false,
  };
}

/** The links as saved: web addresses only, labels trimmed, at most ten, legacy ids replaced. */
export function toSavedLinks(links: EventLink[]): EventLink[] {
  return links
    .map((link) => ({ ...link, url: link.url.trim() }))
    .filter((link) => isValidHttpUrl(link.url))
    .slice(0, EVENT_LINK_LIMIT)
    .map((link) => ({
      ...link,
      id: link.id.startsWith('legacy-') ? generateUuid() : link.id,
      label: link.label.trim().slice(0, EVENT_LINK_LABEL_MAX) || EVENT_LINK_KIND_LABELS[link.kind],
    }));
}

/**
 * The link the details' one filled button opens: the first booking-type link, else the first Website.
 * `isAnyKind` (outside Easier planning, where no Links row shows the rest) falls back to the first link.
 */
export function getPrimaryEventLink(links: EventLink[], { isAnyKind }: { isAnyKind: boolean }) {
  return (
    links.find((link) => link.kind === 'RESERVATION' || link.kind === 'TICKETS' || link.kind === 'BOOKING') ??
    links.find((link) => link.kind === 'WEBSITE') ??
    (isAnyKind ? links[0] : undefined) ??
    null
  );
}

/** The photo an event's links give it: the first Website's preview, else the first link with one. */
export function getEventLinkImage(links: EventLink[]) {
  const website = links.find((link) => link.kind === 'WEBSITE' && link.preview?.imageUrl);
  return (website ?? links.find((link) => link.preview?.imageUrl))?.preview?.imageUrl ?? null;
}

/** Today's single-link form editing the first link and keeping the rest; an empty address removes it. */
export function setFirstEventLink(
  links: EventLink[],
  first: { url: string; preview: LinkPreview | null; kind: EventLinkKind | null },
): EventLink[] {
  const url = first.url.trim();
  const rest = links.slice(1);
  if (!url) return rest;
  const current = links[0];
  if (current && current.url === url) {
    const kind = first.kind ?? current.kind;
    return [{ ...current, kind, label: kind === current.kind ? current.label : EVENT_LINK_KIND_LABELS[kind], preview: first.preview ?? current.preview }, ...rest];
  }
  return [createEventLink(url, rest, { preview: first.preview, kind: first.kind }), ...rest];
}
