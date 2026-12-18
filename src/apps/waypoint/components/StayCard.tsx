import { useState, type KeyboardEvent } from 'react';

import { Badge, Button } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';

import LocationLink from '@apps/waypoint/components/LocationLink';
import NoExpenseBadge from '@apps/waypoint/components/NoExpenseBadge';
import { getStaySubject } from '@apps/waypoint/utils/relatedSubjects';
import MapNavigationButton from '@apps/waypoint/components/MapNavigationButton';
import { getStayNavigationLocation } from '@apps/waypoint/utils/navigationLocation';
import PlaceDetailsDrawer from '@apps/waypoint/components/PlaceDetailsDrawer';
import NotesField from '@apps/waypoint/components/NotesField';
import FallbackImage from '@/components/FallbackImage';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import ExternalLinkText from '@/components/ExternalLinkText';
import { getDisplayImage } from '@/utils/enrichmentUtils';
import { STAY_TYPE_LABELS } from '@apps/waypoint/constants';
import type { Stay, TripSpace } from '@apps/waypoint/types';
import {
  formatStayTimeRange,
  getStayTimezoneLabel,
  type ZoneStyle,
} from '@apps/waypoint/utils/tripTime';

interface StayCardProps {
  trip: TripSpace;
  stay: Stay;
  canEdit: boolean;
  /** `onSuccess`, when given, is the mobile details drawer's own close — call it only once
   * the edit actually completes, not just because the edit modal was opened. */
  onEdit: (stay: Stay, onSuccess?: () => void) => void;
  onSaveNotes: (stay: Stay, notes: string) => Promise<void>;
}

const STAY_NOTES_PLACEHOLDER = 'Gate code, host contact, parking instructions…';

export interface StayDetailLinesProps {
  trip: TripSpace;
  stay: Stay;
  showTitle: boolean;
  showExtras: boolean;
  showNotesIndicator?: boolean;
  /** Cards abbreviate the zone ("PDT"); the full details view spells it out. */
  zoneStyle?: ZoneStyle;
  canEdit: boolean;
  onSaveNotes: (stay: Stay, notes: string) => Promise<void>;
  onNotesDirtyChange?: (isDirty: boolean) => void;
}

export function StayDetailLines({
  trip,
  stay,
  showTitle,
  showExtras,
  showNotesIndicator,
  zoneStyle = 'short',
  canEdit,
  onSaveNotes,
  onNotesDirtyChange,
}: StayDetailLinesProps) {
  const timezoneLabel = getStayTimezoneLabel(trip, stay, zoneStyle);

  return (
    <>
      <div className='flex flex-wrap items-center gap-2'>
        {showTitle && <h3 className='font-semibold'>{stay.name}</h3>}
        <Badge variant='muted' outline>
          {STAY_TYPE_LABELS[stay.stayType ?? 'OTHER']}
        </Badge>
        {!showTitle && (
          <NoExpenseBadge
            getSubject={() => getStaySubject(trip, stay)}
            isStatic
          />
        )}
        {showNotesIndicator && stay.notes && (
          <span
            className='bg-primary inline-block h-1.5 w-1.5 shrink-0 rounded-full'
            role='img'
            aria-label='Has notes'
            title='Has notes'
          />
        )}
      </div>
      <LocationLink
        {...getStayNavigationLocation(stay)}
        label={stay.address}
        showCopy={!showTitle}
      />
      <p className='text-muted-foreground text-sm'>
        {formatStayTimeRange(trip, stay)}
      </p>
      {timezoneLabel && (
        <p className='text-muted-foreground text-xs'>{timezoneLabel}</p>
      )}
      {stay.linkUrl && (
        <div onClick={(clickEvent) => clickEvent.stopPropagation()}>
          <ExternalLinkText href={stay.linkUrl} />
        </div>
      )}
      {showExtras && stay.confirmationCode && (
        <p className='text-sm'>
          <span className='text-muted-foreground'>Confirmation · </span>
          <span className='font-medium'>{stay.confirmationCode}</span>
        </p>
      )}
      {showExtras && (
        <NotesField
          key={stay.id}
          notes={stay.notes}
          canEdit={canEdit}
          onSave={(notes) => onSaveNotes(stay, notes)}
          variant='link'
          onDirtyChange={onNotesDirtyChange}
          placeholder={STAY_NOTES_PLACEHOLDER}
        />
      )}
    </>
  );
}

export function StayCard({
  trip,
  stay,
  canEdit,
  onEdit,
  onSaveNotes,
}: StayCardProps) {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [isNoteDirty, setIsNoteDirty] = useState(false);
  const closeDrawer = () => {
    setIsNoteDirty(false);
    setIsDrawerOpen(false);
  };
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const imageUrl = getDisplayImage(stay);
  const drawerTriggerProps = isSmallScreen
    ? {
        role: 'button',
        tabIndex: 0,
        'aria-label': `Open details for ${stay.name}`,
        onClick: () => setIsDrawerOpen(true),
        onKeyDown: (keyEvent: KeyboardEvent<HTMLElement>) => {
          if (
            keyEvent.target === keyEvent.currentTarget &&
            (keyEvent.key === 'Enter' || keyEvent.key === ' ')
          ) {
            keyEvent.preventDefault();
            setIsDrawerOpen(true);
          }
        },
      }
    : {};

  return (
    <>
      <div>
        <article
          {...drawerTriggerProps}
          className={join(
            'border-border bg-card relative flex flex-col overflow-hidden rounded-lg border sm:flex-row',
            isSmallScreen && 'cursor-pointer',
          )}
        >
          {imageUrl && (
            <FallbackImage
              src={imageUrl}
              alt=''
              className='aspect-video w-full object-cover sm:aspect-auto sm:w-44 sm:shrink-0'
            />
          )}
          <div className='flex min-w-0 flex-1 flex-col'>
            <div className='flex min-w-0 items-start justify-between gap-3 p-4'>
              <div className='min-w-0 space-y-1'>
                <StayDetailLines
                  trip={trip}
                  stay={stay}
                  showTitle
                  showExtras={false}
                  showNotesIndicator={isSmallScreen}
                  canEdit={canEdit}
                  onSaveNotes={onSaveNotes}
                />
              </div>
              {!isSmallScreen && (
                <div className='flex shrink-0 gap-2'>
                  <MapNavigationButton {...getStayNavigationLocation(stay)} />
                  {canEdit && (
                    <Button
                      type='button'
                      size='sm'
                      variant='secondary'
                      onClick={() => onEdit(stay)}
                    >
                      Modify
                    </Button>
                  )}
                </div>
              )}
            </div>
            {!isSmallScreen && (stay.notes || canEdit) && (
              <div className='-mt-2 px-4 pb-3'>
                <NotesField
                  key={stay.id}
                  notes={stay.notes}
                  canEdit={canEdit}
                  onSave={(notes) => onSaveNotes(stay, notes)}
                  variant='subtle'
                  onEditingChange={setIsEditingNotes}
                  placeholder={STAY_NOTES_PLACEHOLDER}
                />
              </div>
            )}
          </div>
          {!isSmallScreen && (
            <div
              className={join(
                'absolute right-4 bottom-4',
                isEditingNotes && 'hidden',
              )}
            >
              <NoExpenseBadge getSubject={() => getStaySubject(trip, stay)} />
            </div>
          )}
        </article>
        {isSmallScreen && (
          <div className='flex justify-end pr-4'>
            <NoExpenseBadge
              variant='tab'
              getSubject={() => getStaySubject(trip, stay)}
            />
          </div>
        )}
      </div>
      {isSmallScreen && (
        <PlaceDetailsDrawer
          isNoteDirty={isNoteDirty}
          isOpen={isDrawerOpen}
          onClose={closeDrawer}
          title={stay.name}
          imageUrl={imageUrl}
          location={getStayNavigationLocation(stay)}
          linkUrl={stay.linkUrl}
          onEdit={
            canEdit
              ? () => {
                  closeDrawer();
                  onEdit(stay);
                }
              : null
          }
          expenseTarget={{
            link: { kind: 'STAY', id: stay.id },
            getSubject: () => getStaySubject(trip, stay),
          }}
        >
          <StayDetailLines
            trip={trip}
            stay={stay}
            zoneStyle='long'
            showTitle={false}
            showExtras
            canEdit={canEdit}
            onSaveNotes={onSaveNotes}
            onNotesDirtyChange={setIsNoteDirty}
          />
        </PlaceDetailsDrawer>
      )}
    </>
  );
}

export default StayCard;
