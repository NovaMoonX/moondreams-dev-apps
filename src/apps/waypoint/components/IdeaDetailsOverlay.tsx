import {
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Badge, Button } from '@moondreamsdev/dreamer-ui/components';
import Popover from '@/components/Popover';
import { useActionModal, useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarDays, ExternalLink, Pencil, Star } from 'lucide-react';

import ActionTiles from '@/components/ActionTiles';
import DebugDetails from '@/components/DebugDetails';
import Drawer from '@/components/Drawer';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useSheetHistory } from '@/hooks/useBackHistory';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useUserInfo } from '@/hooks/useUserInfo';
import { useAppDispatch, useAppSelector } from '@/store';
import { getDayLabel } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import BookStayIdeaForm from '@apps/waypoint/components/BookStayIdeaForm';
import IdeaToEventModal from '@apps/waypoint/components/IdeaToEventModal';
import IdeaFormModal, {
  type IdeaFormFields,
} from '@apps/waypoint/components/IdeaFormModal';
import StayStandingSection from '@apps/waypoint/components/StayStandingSection';
import StayIdeaForm from '@apps/waypoint/components/StayIdeaForm';
import IdeaVoteButton from '@apps/waypoint/components/IdeaVoteButton';
import {
  IDEA_TYPE_CHIP_CLASSES,
  IDEA_TYPE_LABELS,
} from '@apps/waypoint/constants';
import {
  deleteIdea,
  setStayShortlist,
  updateIdea,
} from '@apps/waypoint/store/actions/ideaActions';
import {
  selectIsIdeaOnItinerary,
  selectSortedIdeas,
} from '@apps/waypoint/store/selectors';
import type { TripIdea, TripSpace } from '@apps/waypoint/types';
import { getIdeaTags, getIdeaTiming } from '@apps/waypoint/utils/ideaLabels';
import {
  canCreateItem,
  canDeleteIdea,
  canEditExistingItem,
  canEditIdea,
} from '@apps/waypoint/utils/roleGuards';
import {
  getFactsTypedBy,
  getStayFactsLine,
  getStayNights,
  getStayNightsLabel,
  getListingSite,
  getStaySheetPrice,
} from '@apps/waypoint/utils/stayCandidate';
import { getStayPicks, toLiveStayNights } from '@apps/waypoint/utils/stayPick';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';

let openOverlayId: string | null = null;
const openIdeaListeners = new Set<() => void>();

const subscribeToOpenIdea = (listener: () => void) => {
  openIdeaListeners.add(listener);
  return () => {
    openIdeaListeners.delete(listener);
  };
};

const setOpenIdea = (overlayId: string, isOpen: boolean) => {
  if (isOpen) {
    openOverlayId = overlayId;
  } else if (openOverlayId === overlayId) {
    openOverlayId = null;
  } else {
    return;
  }
  openIdeaListeners.forEach((listener) => listener());
};

type StayIdeaStatus =
  | { kind: 'OPEN' }
  | { kind: 'BOOKED' }
  | { kind: 'NOT_CHOSEN'; bookedName: string | null };

const NO_IDEAS: TripIdea[] = [];

const getBookedLine = (status: StayIdeaStatus) =>
  status.kind === 'BOOKED'
    ? 'Booked · in Stays'
    : status.kind === 'NOT_CHOSEN'
      ? status.bookedName === null
        ? 'You booked another stay for these nights.'
        : `You booked ${status.bookedName} for these nights.`
      : null;

function useStayIdeaStatus(
  trip: TripSpace,
  idea: TripIdea,
): StayIdeaStatus | null {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const isStay = isEasierPlanning && idea.stay !== null;
  const sortedIdeas = useAppSelector((state) =>
    isStay ? selectSortedIdeas(state, trip.id) : NO_IDEAS,
  );
  const staysState = useAppSelector((state) => state.waypoint.stays);
  return useMemo(() => {
    if (!isStay || idea.stay === null) return null;
    const stayIdeas = sortedIdeas.filter((other) => other.ideaType === 'STAY');
    const liveStays = staysState.tripId === trip.id ? staysState.items : [];
    const liveStayNights = toLiveStayNights(liveStays);
    const { pickedIds, notChosenIds } = getStayPicks(
      trip,
      stayIdeas,
      liveStayNights,
    );
    if (pickedIds.has(idea.id)) return { kind: 'BOOKED' };
    if (!notChosenIds.has(idea.id)) return { kind: 'OPEN' };
    const mine = getStayNights(trip, idea.stay);
    const booked = stayIdeas.find((other) => {
      if (!pickedIds.has(other.id) || other.stay === null) return false;
      const theirs =
        (other.convertedToEntityId === null
          ? null
          : liveStayNights.get(other.convertedToEntityId)) ??
        getStayNights(trip, other.stay);
      return theirs.first <= mine.last && mine.first <= theirs.last;
    });
    return {
      kind: 'NOT_CHOSEN',
      bookedName:
        booked === undefined
          ? null
          : (liveStays.find((stay) => stay.id === booked.convertedToEntityId)
              ?.name ?? booked.title),
    };
  }, [isStay, idea, sortedIdeas, staysState, trip]);
}

export interface IdeaOpenProps {
  role: 'button';
  tabIndex: number;
  'aria-label': string;
  onClick: () => void;
  onKeyDown: (keyEvent: KeyboardEvent<HTMLElement>) => void;
}
export type IdeaAnchor = (content: ReactNode) => ReactElement;

interface IdeaDetailsOverlayProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  /** The tappable row. `openProps` opens the details; `anchor` wraps the part (the text) the
   * wider-screen popover appears beside on hover. */
  renderTrigger: (openProps: IdeaOpenProps, anchor: IdeaAnchor) => ReactElement;
}

type IdeaDetailsBodyProps = Pick<
  IdeaDetailsOverlayProps,
  'trip' | 'idea' | 'currentUserId'
> & {
  isDrawer: boolean;
  onEdit: (() => void) | null;
  onModifyFacts: (() => void) | null;
  onDelete: (() => void) | null;
  onAddToItinerary: (() => void) | null;
  addLabel: string;
  stayStatus: StayIdeaStatus | null;
  onBook: (() => void) | null;
  onToggleShortlist: (() => void) | null;
  isShortlisted: boolean;
  shortlistFailure: string | null;
};

const ShortlistFailure = ({ failure }: { failure: string | null }) =>
  failure === null ? null : (
    <div className='space-y-1'>
      <p className='text-destructive text-sm'>{failure}</p>
      <DebugDetails message={failure} />
    </div>
  );

const getVisitLabel = (idea: TripIdea) => {
  const site = idea.ideaType === 'STAY' ? getListingSite(idea.linkUrl) : null;
  return site === null ? 'Visit site' : `Visit on ${site}`;
};

function IdeaDetailsBody({
  trip,
  idea,
  currentUserId,
  isDrawer,
  onEdit,
  onModifyFacts,
  onDelete,
  onAddToItinerary,
  addLabel,
  stayStatus,
  onBook,
  onToggleShortlist,
  isShortlisted,
  shortlistFailure,
}: IdeaDetailsBodyProps) {
  const adderInfo = useUserInfo(idea.addedByUid);
  const adderName = adderInfo?.displayName || 'Someone';
  const isOnItinerary = useAppSelector((state) =>
    selectIsIdeaOnItinerary(state, idea),
  );
  const tags = getIdeaTags(idea);
  const { stay } = idea;
  const factsTyper = useUserInfo(
    stay === null ? null : getFactsTypedBy(stay.candidate),
  );
  const factsLine = stay === null ? null : getStayFactsLine(stay.candidate);
  const stayPrice = stay === null ? null : getStaySheetPrice(trip, stay);
  const visitLabel = getVisitLabel(idea);
  const { days, blocks } = getIdeaTiming(trip, idea);
  const timingText = [
    days.map((day) => getDayLabel(trip.startDate, day)).join(', '),
    blocks.join(' / '),
  ]
    .filter(Boolean)
    .join(' · ');

  const typeChip = (
    <span
      className={join(
        'flex shrink-0 items-center justify-center rounded-full text-sm',
        isDrawer ? 'h-7 w-7' : 'h-9 w-9',
        IDEA_TYPE_CHIP_CLASSES[idea.ideaType],
      )}
    >
      <WaypointMark
        mark={toMark('idea', idea.ideaType)}
        className='h-3.5 w-3.5'
      />
    </span>
  );
  const itineraryBadge = isOnItinerary && stayStatus?.kind !== 'BOOKED' && (
    <Badge variant='success' use='status'>
      On the itinerary
    </Badge>
  );
  const details = (
    <>
      {stayStatus !== null && getBookedLine(stayStatus) !== null && (
        <p className='text-sm font-medium'>{getBookedLine(stayStatus)}</p>
      )}
      {stayStatus?.kind === 'OPEN' && isShortlisted && (
        <p className='text-sm font-medium'>Shortlisted</p>
      )}
      {stay !== null && (
        <div className='space-y-1.5'>
          <p className='text-sm'>
            {stayPrice === null ? (
              'No price yet'
            ) : (
              <>
                {stayPrice.total} ·{' '}
                <span className='font-semibold'>{stayPrice.each}</span>
              </>
            )}
          </p>
          <p className='flex items-center gap-2 text-sm'>
            <CalendarDays className='text-primary h-4 w-4 shrink-0' />
            {getStayNightsLabel(trip, stay)}
          </p>
          {factsLine && (
            <p className='text-sm'>
              {factsLine}
              {factsTyper && (
                <span className='text-muted-foreground block text-xs'>
                  Typed by {factsTyper.displayName || 'Someone'}
                </span>
              )}
            </p>
          )}
        </div>
      )}
      {stay !== null && (
        <StayStandingSection
          trip={trip}
          idea={idea}
          currentUserId={currentUserId}
          onModify={onModifyFacts}
        />
      )}
      {timingText && (
        <p className='flex items-center gap-2 text-sm font-medium'>
          <CalendarDays className='text-primary h-4 w-4 shrink-0' />
          {timingText}
        </p>
      )}
      {tags.length > 0 && (
        <div className='flex flex-wrap gap-1.5'>
          {tags.map((tag) => (
            <Badge key={tag} variant='muted' outline>
              {tag}
            </Badge>
          ))}
        </div>
      )}
      {idea.notes && <p className='text-sm'>{idea.notes}</p>}
    </>
  );

  if (isDrawer) {
    return (
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center gap-2'>
          {typeChip}
          <span className='text-sm font-medium'>
            {IDEA_TYPE_LABELS[idea.ideaType]}
          </span>
          {itineraryBadge}
        </div>
        <p className='text-muted-foreground text-sm'>
          Suggested by {adderName}
        </p>
        {details}
        <div className='flex justify-center pt-2'>
          <IdeaVoteButton
            trip={trip}
            idea={idea}
            currentUserId={currentUserId}
            isProminent
          />
        </div>
      </div>
    );
  }

  return (
    <div className='space-y-3'>
      <div className='flex items-start gap-3'>
        {typeChip}
        <div className='min-w-0'>
          <h3 className='font-semibold'>{idea.title}</h3>
          <p className='text-muted-foreground text-xs'>
            {IDEA_TYPE_LABELS[idea.ideaType]} · Suggested by {adderName}
          </p>
        </div>
      </div>
      {itineraryBadge}
      {details}
      <div className='border-border flex items-center justify-between gap-2 border-t pt-3'>
        <IdeaVoteButton trip={trip} idea={idea} currentUserId={currentUserId} />
        <div className='flex flex-wrap items-center justify-end gap-2'>
          {onAddToItinerary && (
            <Button type='button' size='sm' onClick={onAddToItinerary}>
              {addLabel}
            </Button>
          )}
          {onBook && (
            <Button type='button' size='sm' onClick={onBook}>
              We booked this one
            </Button>
          )}
          {onToggleShortlist && (
            <Button
              type='button'
              size='sm'
              variant='secondary'
              onClick={onToggleShortlist}
            >
              {isShortlisted ? 'Take off the shortlist' : 'Shortlist'}
            </Button>
          )}
          <ShortlistFailure failure={shortlistFailure} />
          {onEdit && (
            <Button
              type='button'
              size='sm'
              variant='secondary'
              onClick={onEdit}
            >
              Modify
            </Button>
          )}
          {onDelete && (
            <Button
              type='button'
              size='sm'
              variant='secondary'
              className='text-destructive!'
              onClick={onDelete}
            >
              Delete
            </Button>
          )}
          {idea.linkUrl && (
            <Button
              href={idea.linkUrl}
              target='_blank'
              rel='noreferrer'
              size='sm'
              variant='secondary'
            >
              {visitLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Phones get a bottom drawer with a big centered vote; wider screens a popover that opens on
 * hover, beside the idea's text. */
function IdeaDetailsOverlay({
  trip,
  idea,
  currentUserId,
  renderTrigger,
}: IdeaDetailsOverlayProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const { confirm } = useActionModal();
  const adderInfo = useUserInfo(idea.addedByUid);
  const adderName = adderInfo?.displayName || 'Someone';
  const isSmallScreen = useMediaQuery().isBelow('sm');
  const addLabel = useIsGateOpen('waypoint', 'easier-planning')
    ? 'Add to the plan'
    : 'Add to itinerary';
  const isOnItinerary = useAppSelector((state) =>
    selectIsIdeaOnItinerary(state, idea),
  );
  // Keyed per rendered card, not per idea: the same idea can sit on Overview and in the Ideas list.
  const overlayId = useId();
  const isOpen = useSyncExternalStore(
    subscribeToOpenIdea,
    () => openOverlayId === overlayId,
  );
  const setIsOpen = (open: boolean) => setOpenIdea(overlayId, open);
  const { dialogId, onDialogClose } = useSheetHistory(
    isOpen && isSmallScreen,
    () => setIsOpen(false),
  );
  const [isEditing, setIsEditing] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const stayStatus = useStayIdeaStatus(trip, idea);
  const isShortlisted = idea.stay?.candidate.isShortlisted === true;
  const [shortlistFailure, setShortlistFailure] = useState<string | null>(null);
  const canEdit = canEditIdea(trip, currentUserId, idea);
  const canDelete = canDeleteIdea(trip, currentUserId, idea);
  const visitLabel = getVisitLabel(idea);
  const openProps: IdeaOpenProps = {
    role: 'button',
    tabIndex: 0,
    'aria-label': `Open details for ${idea.title}`,
    onClick: () => setIsOpen(true),
    onKeyDown: (keyEvent) => {
      if (
        keyEvent.target === keyEvent.currentTarget &&
        (keyEvent.key === 'Enter' || keyEvent.key === ' ')
      ) {
        keyEvent.preventDefault();
        setIsOpen(true);
      }
    },
  };
  const startConverting =
    idea.ideaType !== 'STAY' &&
    !isOnItinerary &&
    canCreateItem(trip, currentUserId)
      ? () => {
          setIsOpen(false);
          setIsConverting(true);
        }
      : null;
  const startBooking =
    stayStatus?.kind === 'OPEN' && canCreateItem(trip, currentUserId)
      ? () => {
          setIsOpen(false);
          setIsBooking(true);
        }
      : null;
  const toggleShortlist =
    stayStatus?.kind === 'OPEN' && canEditExistingItem(trip, currentUserId)
      ? async () => {
          try {
            setShortlistFailure(null);
            await dispatch(
              setStayShortlist({
                uid: currentUserId,
                trip,
                idea,
                isShortlisted: !isShortlisted,
              }),
            ).unwrap();
          } catch (shortlistError) {
            setShortlistFailure(
              `Couldn't change the shortlist. ${getErrorMessage(shortlistError, 'Check your connection.')}`,
            );
          }
        }
      : null;
  const startEditing = canEdit
    ? () => {
        setIsOpen(false);
        setIsEditing(true);
      }
    : null;

  const handleSave = async (fields: IdeaFormFields) => {
    setIsSubmitting(true);
    try {
      await dispatch(
        updateIdea({ uid: currentUserId, trip, idea, ...fields }),
      ).unwrap();
      setIsEditing(false);
    } catch (saveError) {
      addToast({
        title: 'Unable to save this idea',
        description: getErrorMessage(saveError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    setIsSubmitting(true);
    try {
      await dispatch(deleteIdea({ uid: currentUserId, trip, idea })).unwrap();
      setIsEditing(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const deleteAsAdmin = async () => {
    const confirmed = await confirm({
      title: 'Delete idea',
      message: `This is ${adderName}'s idea, not yours. Delete "${idea.title}" for everyone?${
        isOnItinerary
          ? " It's already on the itinerary, and that event stays exactly as it is."
          : ''
      }`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    try {
      await handleDelete();
    } catch (deleteError) {
      addToast({
        title: 'Unable to delete this idea',
        description: getErrorMessage(deleteError, 'Please try again.'),
        type: 'error',
      });
    }
  };
  const startAdminDelete =
    canDelete && !canEdit ? () => void deleteAsAdmin() : null;

  const editModal =
    isEditing &&
    (idea.ideaType === 'STAY' ? (
      <StayIdeaForm
        key={idea.id}
        isOpen
        trip={trip}
        currentUserId={currentUserId}
        canPost
        idea={idea}
        isSubmitting={isSubmitting}
        onSubmit={handleSave}
        onDelete={handleDelete}
        onClose={() => setIsEditing(false)}
      />
    ) : (
      <IdeaFormModal
        key={idea.id}
        isOpen
        trip={trip}
        defaultType={idea.ideaType}
        idea={idea}
        canPost
        isSubmitting={isSubmitting}
        onSubmit={handleSave}
        onDelete={handleDelete}
        onClose={() => setIsEditing(false)}
      />
    ));

  const bookModal = isBooking && (
    <BookStayIdeaForm
      key={idea.id}
      trip={trip}
      idea={idea}
      currentUserId={currentUserId}
      onClose={() => setIsBooking(false)}
    />
  );

  const convertModal = isConverting && (
    <IdeaToEventModal
      key={idea.id}
      trip={trip}
      idea={idea}
      currentUserId={currentUserId}
      onClose={() => setIsConverting(false)}
    />
  );

  if (isSmallScreen) {
    return (
      <>
        {renderTrigger(openProps, (content) => (
          <>{content}</>
        ))}
        <Drawer
          id={dialogId}
          isOpen={isOpen}
          onClose={onDialogClose}
          title={idea.title}
          showCloseButton
          footer={
            idea.linkUrl ||
            startConverting ||
            startBooking ||
            toggleShortlist ||
            startEditing ||
            startAdminDelete ? (
              <div className='flex flex-col gap-2'>
                {startBooking && (
                  <Button type='button' size='lg' onClick={startBooking}>
                    We booked this one
                  </Button>
                )}
                {startConverting && (
                  <Button type='button' size='lg' onClick={startConverting}>
                    {addLabel}
                  </Button>
                )}
                {stayStatus !== null ? (
                  <ActionTiles
                    tiles={[
                      ...(toggleShortlist
                        ? [
                            {
                              key: 'shortlist',
                              icon: (
                                <Star
                                  className={join(
                                    isShortlisted &&
                                      'text-primary fill-current',
                                  )}
                                />
                              ),
                              label: isShortlisted
                                ? 'Shortlisted'
                                : 'Shortlist',
                              onClick: () => void toggleShortlist(),
                            },
                          ]
                        : []),
                      ...(idea.linkUrl
                        ? [
                            {
                              key: 'visit',
                              icon: <ExternalLink />,
                              label: 'Open listing',
                              onClick: () =>
                                window.open(
                                  idea.linkUrl ?? '',
                                  '_blank',
                                  'noopener,noreferrer',
                                ),
                            },
                          ]
                        : []),
                      ...(startEditing
                        ? [
                            {
                              key: 'modify',
                              icon: <Pencil />,
                              label: 'Modify',
                              onClick: startEditing,
                            },
                          ]
                        : []),
                    ]}
                  />
                ) : (
                  <>
                    {idea.linkUrl && (
                      <Button
                        href={idea.linkUrl}
                        target='_blank'
                        rel='noreferrer'
                        size='lg'
                        variant='secondary'
                      >
                        {visitLabel}
                      </Button>
                    )}
                    {startEditing && (
                      <Button
                        type='button'
                        size='lg'
                        variant='secondary'
                        onClick={startEditing}
                      >
                        Modify
                      </Button>
                    )}
                  </>
                )}
                <ShortlistFailure failure={shortlistFailure} />
                {startAdminDelete && (
                  <Button
                    type='button'
                    size='lg'
                    variant='secondary'
                    className='text-destructive!'
                    onClick={startAdminDelete}
                  >
                    Delete
                  </Button>
                )}
              </div>
            ) : undefined
          }
        >
          {isOpen && (
            <IdeaDetailsBody
              trip={trip}
              idea={idea}
              currentUserId={currentUserId}
              isDrawer
              onEdit={null}
              onModifyFacts={startEditing}
              onDelete={null}
              onAddToItinerary={null}
              addLabel={addLabel}
              stayStatus={stayStatus}
              onBook={null}
              onToggleShortlist={null}
              isShortlisted={isShortlisted}
              shortlistFailure={shortlistFailure}
            />
          )}
        </Drawer>
        {editModal}
        {convertModal}
        {bookModal}
      </>
    );
  }

  return (
    <>
      {renderTrigger(openProps, (content) => (
        <Popover
          trigger={<div>{content}</div>}
          isOpen={isOpen && !isEditing}
          onOpenChange={(open) => !isEditing && setIsOpen(open)}
          hoverable
          placement='right'
          alignment='start'
          offset={12}
          className='border-border w-80 cursor-default rounded-xl border p-4 shadow-xl'
        >
          {isOpen && (
            <IdeaDetailsBody
              trip={trip}
              idea={idea}
              currentUserId={currentUserId}
              isDrawer={false}
              onEdit={startEditing}
              onModifyFacts={startEditing}
              onDelete={startAdminDelete}
              onAddToItinerary={startConverting}
              addLabel={addLabel}
              stayStatus={stayStatus}
              onBook={startBooking}
              onToggleShortlist={
                toggleShortlist === null ? null : () => void toggleShortlist()
              }
              isShortlisted={isShortlisted}
              shortlistFailure={shortlistFailure}
            />
          )}
        </Popover>
      ))}
      {editModal}
      {convertModal}
      {bookModal}
    </>
  );
}

export default IdeaDetailsOverlay;
