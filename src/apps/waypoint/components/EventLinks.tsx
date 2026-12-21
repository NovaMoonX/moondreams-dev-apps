import { useState } from 'react';
import { useStore } from 'react-redux';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight, ExternalLink, Link2 } from 'lucide-react';

import ExternalLinkText from '@/components/ExternalLinkText';
import FormSheet from '@/components/FormSheet';
import LinkAttachField from '@/components/forms/LinkAttachField';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoveChoices from '@/components/MoveChoices';
import ReorderList from '@/components/ReorderList';
import { useAuth } from '@/hooks/useAuth';
import type { LinkPreview } from '@/lib/linkMetadata/types';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch, type RootState } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { getWebLinkHost, toWebLink } from '@/utils/urlUtils';
import {
  EVENT_LINK_KIND_LABELS,
  EVENT_LINK_LABEL_MAX,
  EVENT_LINK_LIMIT,
} from '@apps/waypoint/constants';
import { updateEventLinks } from '@apps/waypoint/store/actions/eventActions';
import type { EventLink, TimelineEvent, TripSpace } from '@apps/waypoint/types';
import {
  createEventLink,
  readEventLinks,
} from '@apps/waypoint/utils/eventLinks';
import { isGoogleMapsLink } from '@apps/waypoint/utils/linkLabels';

interface EventLinksRowProps {
  links: EventLink[];
  /** The footer already opens a link, so one link needs no row. */
  hasFooterLink: boolean;
}

/** One quiet "Links" row of labels, each opening its link. */
export function EventLinksRow({ links, hasFooterLink }: EventLinksRowProps) {
  if (links.length === 0 || (links.length === 1 && hasFooterLink)) return null;
  return (
    <div
      className='flex min-w-0 items-start gap-2 text-sm'
      onClick={(clickEvent) => clickEvent.stopPropagation()}
    >
      <Link2
        className='text-muted-foreground mt-0.5 h-4 w-5 shrink-0'
        aria-hidden='true'
      />
      <span className='sr-only'>Links</span>
      <span className='flex min-w-0 flex-wrap items-center gap-x-1 gap-y-5'>
        {links.map((link, index) => (
          <span
            key={link.id}
            className='inline-flex min-w-0 items-center gap-1'
          >
            <a
              href={link.url}
              target='_blank'
              rel='noreferrer'
              className='text-primary relative inline-flex max-w-full min-w-0 items-center gap-1 before:absolute before:inset-x-0 before:-inset-y-2.5 hover:underline'
            >
              <span className='truncate'>{link.label}</span>
              <ExternalLink className='h-3 w-3 shrink-0' aria-hidden='true' />
            </a>
            {index < links.length - 1 && (
              <span className='text-muted-foreground' aria-hidden='true'>
                ·
              </span>
            )}
          </span>
        ))}
      </span>
    </div>
  );
}

interface AddEventLinkProps {
  trip: TripSpace;
  event: TimelineEvent;
  links: EventLink[];
}

/** "Add a link" in the details: paste one, labelled from its address, saved straight onto the event. */
export function AddEventLink({ trip, event, links }: AddEventLinkProps) {
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { user } = useAuth();
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const webLink = toWebLink(url);
  const isMapLink = webLink !== null && isGoogleMapsLink(webLink);
  const isFull = links.length >= EVENT_LINK_LIMIT;

  const close = () => {
    setIsOpen(false);
    setUrl('');
    setPreview(null);
  };

  const write = (next: EventLink[]) =>
    dispatch(
      updateEventLinks({ uid: user?.uid ?? '', trip, event, links: next }),
    ).unwrap();

  const showFailure = (error: unknown) => {
    console.error(error);
    addToast({
      title: 'Couldn’t save the link',
      description: getErrorMessage(error, 'Please try again.'),
      type: 'error',
    });
  };

  const undoAdd = (linkId: string) => {
    const { events } = store.getState().waypoint;
    const live =
      events.tripId === trip.id
        ? events.items.find((item) => item.id === event.id)
        : undefined;
    if (live === undefined) return Promise.resolve();
    return write(readEventLinks(live).filter((item) => item.id !== linkId));
  };

  const save = () => {
    if (webLink === null || isMapLink || isFull) return;
    const link = createEventLink(webLink, links, { preview });
    setIsSaving(true);
    write([...links, link])
      .then(() => {
        close();
        addToast({
          title: `Added the ${link.label === link.url ? 'link' : link.label}`,
          type: 'success',
          duration: UNDO_WINDOW_MS,
          action: {
            label: 'Undo',
            onClick: () => void undoAdd(link.id).catch(showFailure),
          },
        });
      })
      .catch(showFailure)
      .finally(() => setIsSaving(false));
  };

  return (
    <>
      <Button
        type='button'
        variant='tertiary'
        className='border-border h-10 w-full justify-start gap-3 rounded-xl border px-3 text-sm font-normal'
        onClick={(clickEvent) => {
          clickEvent.stopPropagation();
          setIsOpen(true);
        }}
      >
        <Link2 className='text-muted-foreground h-4 w-4' aria-hidden='true' />
        Add a link
      </Button>
      <FormSheet isOpen={isOpen} onClose={close} title='Add a link'>
        <form
          className='space-y-4'
          onSubmit={(submitEvent) => {
            submitEvent.preventDefault();
            save();
          }}
        >
          <LinkAttachField
            url={url}
            preview={preview}
            label=''
            startRevealed
            hasSaveButton
            placeholder='Paste a website, menu or booking'
            onDraftChange={(text) => {
              setUrl(text);
              setPreview(null);
            }}
            onChange={(nextUrl, nextPreview) => {
              setUrl(nextUrl);
              setPreview(nextPreview);
            }}
          />
          {isMapLink && (
            <p className='text-muted-foreground text-sm'>
              That’s a map link. Set the place in Modify instead.
            </p>
          )}
          {isFull && (
            <p className='text-muted-foreground text-sm'>
              That’s 10 links. Remove one to add another.
            </p>
          )}
          <ModalFooterActions
            cancelAction={
              <Button type='button' variant='secondary' onClick={close}>
                Cancel
              </Button>
            }
            rightActions={
              <Button
                type='submit'
                loading={isSaving}
                disabled={webLink === null || isMapLink || isFull}
              >
                Add link
              </Button>
            }
          />
        </form>
      </FormSheet>
    </>
  );
}

interface EventLinksFieldProps {
  links: EventLink[];
  onChange: (links: EventLink[]) => void;
}

const getHost = (url: string) => getWebLinkHost(url) ?? url;

/** The form's links: each labelled from its address, renamed or removed in its own sheet, reordered by dragging. */
export function EventLinksField({ links, onChange }: EventLinksFieldProps) {
  const [draftUrl, setDraftUrl] = useState('');
  const [addCount, setAddCount] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = links.find((link) => link.id === openId) ?? null;
  const openedIndex = opened ? links.indexOf(opened) : -1;
  const webLink = toWebLink(draftUrl);
  const isMapLink = webLink !== null && isGoogleMapsLink(webLink);
  const isFull = links.length >= EVENT_LINK_LIMIT;
  const isAlreadyListed =
    webLink !== null && links.some((existing) => existing.url === webLink);

  const add = (url: string, preview: LinkPreview | null) => {
    const link = toWebLink(url);
    if (
      link === null ||
      isGoogleMapsLink(link) ||
      isFull ||
      links.some((existing) => existing.url === link)
    )
      return;
    onChange([...links, createEventLink(link, links, { preview })]);
    setDraftUrl('');
    setAddCount((count) => count + 1);
  };

  const moveTo = (id: string, toIndex: number) => {
    const moving = links.find((link) => link.id === id);
    if (!moving) return;
    const rest = links.filter((link) => link.id !== id);
    onChange([...rest.slice(0, toIndex), moving, ...rest.slice(toIndex)]);
  };

  const rename = (id: string, label: string) =>
    onChange(
      links.map((link) =>
        link.id === id
          ? { ...link, label: label.slice(0, EVENT_LINK_LABEL_MAX) }
          : link,
      ),
    );

  return (
    <div className='space-y-3'>
      {links.length > 0 && (
        <ReorderList
          groups={[
            {
              id: 'links',
              label: null,
              items: links,
              isOrdered: links.length > 1,
            },
          ]}
          handleLabel='Reorder link'
          getItemLabel={(link) => link.label}
          onMove={({ itemId, toIndex }) => moveTo(itemId, toIndex)}
          onOpen={(link) => setOpenId(link.id)}
          renderRow={(link) => (
            <span className='flex min-w-0 items-center gap-2'>
              <span className='min-w-0 flex-1'>
                <span className='block truncate font-medium'>
                  {link.label || EVENT_LINK_KIND_LABELS[link.kind]}
                </span>
                <span className='text-muted-foreground block truncate text-xs'>
                  {link.isFromGoogleMaps
                    ? `${getHost(link.url)} · From Google Maps`
                    : getHost(link.url)}
                </span>
              </span>
              <ChevronRight
                className='text-muted-foreground h-4 w-4 shrink-0'
                aria-hidden='true'
              />
            </span>
          )}
        />
      )}
      {isFull ? (
        <p className='text-muted-foreground text-sm'>
          That’s 10 links. Remove one to add another.
        </p>
      ) : (
        <LinkAttachField
          key={addCount}
          url=''
          preview={null}
          label=''
          startRevealed
          placeholder={
            links.length === 0
              ? 'Paste a website, menu or booking'
              : 'Paste another link'
          }
          onDraftChange={setDraftUrl}
          onChange={add}
          shouldFetchOnMount={false}
        />
      )}
      {isMapLink && (
        <p className='text-muted-foreground text-sm'>
          That’s a map link. Pick the place under Location instead.
        </p>
      )}
      {isAlreadyListed && (
        <p className='text-muted-foreground text-sm'>
          That link is already on this event.
        </p>
      )}
      <FormSheet
        isOpen={opened !== null}
        onClose={() => setOpenId(null)}
        title='Link'
      >
        {opened && (
          <div className='space-y-4'>
            <div className='space-y-1.5'>
              <Label htmlFor='event-link-label'>Name</Label>
              <Input
                id='event-link-label'
                value={opened.label}
                maxLength={EVENT_LINK_LABEL_MAX}
                placeholder={EVENT_LINK_KIND_LABELS[opened.kind]}
                onChange={(changeEvent) =>
                  rename(opened.id, changeEvent.target.value)
                }
              />
            </div>
            <ExternalLinkText href={opened.url} />
            {links.length > 1 && (
              <MoveChoices
                itemNoun='link'
                onMoveUp={
                  openedIndex > 0
                    ? () => moveTo(opened.id, openedIndex - 1)
                    : undefined
                }
                onMoveDown={
                  openedIndex < links.length - 1
                    ? () => moveTo(opened.id, openedIndex + 1)
                    : undefined
                }
              />
            )}
            <ModalFooterActions
              cancelAction={
                <Button
                  type='button'
                  variant='destructive'
                  onClick={() => {
                    onChange(links.filter((link) => link.id !== opened.id));
                    setOpenId(null);
                  }}
                >
                  Remove link
                </Button>
              }
              rightActions={
                <Button type='button' onClick={() => setOpenId(null)}>
                  Done
                </Button>
              }
            />
          </div>
        )}
      </FormSheet>
    </div>
  );
}
