import type { ReactNode, RefObject } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';
import {
  Archive,
  CalendarDays,
  Clock,
  Layers,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  Receipt,
  SmilePlus,
} from 'lucide-react';

import Drawer from '@/components/Drawer';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import FallbackImage from '@/components/FallbackImage';
import { getMapNavigationUrl } from '@/utils/mapUrlUtils';
import { useSheetHistory } from '@/hooks/useBackHistory';
import {
  useHasExpense,
  useIsNoExpense,
} from '@apps/waypoint/hooks/useHasExpense';
import { useOpenInMaps } from '@apps/waypoint/hooks/useOpenInMaps';
import type { NoteLeave } from '@apps/waypoint/components/NotesField';
import { useRelatedFlow } from '@apps/waypoint/hooks/useRelatedFlow';
import type { ExpenseLink, TimelineEvent } from '@apps/waypoint/types';
import type { RelatedSubject } from '@apps/waypoint/utils/relatedSubjects';

// The library names the dialog by an id it only gives a plain-text title, so a title with a mark takes that id itself.
const takeDialogTitleId = (heading: HTMLHeadingElement | null) => {
  const id = heading
    ?.closest('[role="dialog"]')
    ?.getAttribute('aria-labelledby');
  if (heading && id) heading.id = id;
};

interface PlaceDetailsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  imageUrl: string | null;
  location: Pick<
    TimelineEvent,
    'locationName' | 'address' | 'latitude' | 'longitude'
  >;
  linkUrl: string | null;
  /** The link button's words under Easier planning ("Reservation", "Tickets", "Website"). */
  linkLabel?: string | null;
  onEdit: (() => void) | null;
  /** "I'm in" or "I'm out", beside the main action. */
  join?: { label: string; onClick: () => void } | null;
  archiveLabel?: string | null;
  onArchive?: (() => void) | null;
  stackLabel?: string | null;
  onStack?: (() => void) | null;
  onSuggest?: (() => void) | null;
  onChangeTime?: (() => void) | null;
  onMoveToDay?: (() => void) | null;
  /** Offers to link or add an expense while this item has none and nobody marked it as needing none. */
  expenseTarget?: {
    link: ExpenseLink;
    getSubject: () => RelatedSubject;
  } | null;
  /** The note in the details: every way out of the drawer asks through it first. */
  noteLeaveRef?: RefObject<NoteLeave | null>;
  /** Sits first in the body, above the photo. */
  lead?: ReactNode;
  /** The to-dos have their own block, so the row that links or adds one is left out. */
  isTodoRowHidden?: boolean;
  /** Draws before the title on its line. */
  titleMark?: ReactNode;
  /** Offered as an action row when the photo takes the title line's mark. */
  onChooseMark?: (() => void) | null;
  children: ReactNode;
}

export function PlaceDetailsDrawer({
  isOpen,
  onClose,
  title,
  imageUrl,
  location,
  linkUrl,
  linkLabel = null,
  onEdit,
  join = null,
  archiveLabel,
  onArchive,
  stackLabel,
  onStack,
  onSuggest,
  onChangeTime,
  onMoveToDay,
  expenseTarget = null,
  noteLeaveRef,
  lead = null,
  isTodoRowHidden = false,
  titleMark = null,
  onChooseMark = null,
  children,
}: PlaceDetailsDrawerProps) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const { navigate } = useOpenInMaps();
  const leaveThen = (then: () => void) => {
    const leave = noteLeaveRef?.current;
    if (leave) leave(then);
    else then();
  };
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, () =>
    leaveThen(onClose),
  );
  const {
    startLinkExpense,
    startLinkChecklist,
    canAddExpenses,
    canManageChecklist,
  } = useRelatedFlow();
  const hasExpense = useHasExpense(
    expenseTarget?.link.kind ?? 'EVENT',
    expenseTarget?.link.id ?? '',
  );
  const isNoExpense = useIsNoExpense(
    expenseTarget?.link.kind ?? 'EVENT',
    expenseTarget?.link.id ?? '',
  );
  const canLinkExpense =
    expenseTarget !== null && canAddExpenses && !hasExpense && !isNoExpense;
  const canLinkTodo =
    expenseTarget !== null &&
    !isTodoRowHidden &&
    canManageChecklist &&
    expenseTarget.getSubject().tracksTodos;
  const canNavigate = getMapNavigationUrl(location) !== null;
  const hasMoreActions = Boolean(
    onStack ||
    onArchive ||
    onSuggest ||
    onChangeTime ||
    onMoveToDay ||
    onChooseMark ||
    canLinkExpense ||
    canLinkTodo,
  );
  const primaryLabel = canNavigate
    ? 'Navigate'
    : linkUrl
      ? 'Visit site'
      : onEdit
        ? 'Modify'
        : null;

  const getFooter = () => {
    if (primaryLabel === null && join === null) {
      return undefined;
    }
    return (
      <div className='flex items-center gap-2'>
        {primaryLabel === null && join && (
          <Button
            type='button'
            size='lg'
            variant='secondary'
            className='flex-1'
            onClick={join.onClick}
          >
            {join.label}
          </Button>
        )}
        {primaryLabel === 'Navigate' && (
          <Button
            type='button'
            size='lg'
            className='min-w-0 flex-1'
            onClick={() => navigate(location)}
          >
            Navigate
          </Button>
        )}
        {primaryLabel === 'Visit site' && linkUrl && (
          <Button
            href={linkUrl}
            target='_blank'
            rel='noreferrer'
            size='lg'
            className='flex-1'
          >
            {isEasierPlanning && linkLabel ? linkLabel : 'Visit site'}
          </Button>
        )}
        {primaryLabel === 'Modify' && onEdit && (
          <Button
            type='button'
            size='lg'
            className='flex-1'
            onClick={() => leaveThen(onEdit)}
          >
            Modify
          </Button>
        )}
        {primaryLabel !== null && join && (
          <Button
            type='button'
            size='lg'
            variant='secondary'
            className='shrink-0 !px-4 whitespace-nowrap'
            onClick={join.onClick}
          >
            {join.label}
          </Button>
        )}
        {primaryLabel !== 'Modify' && onEdit && (
          <Button
            type='button'
            size='lg'
            variant='secondary'
            className={
              join === null
                ? 'shrink-0 whitespace-nowrap'
                : 'shrink-0 self-stretch !px-3.5'
            }
            aria-label={join === null ? undefined : 'Modify'}
            title={join === null ? undefined : 'Modify'}
            onClick={() => leaveThen(onEdit)}
          >
            {join === null ? 'Modify' : <Pencil className='h-5 w-5' />}
          </Button>
        )}
      </div>
    );
  };

  return (
    <Drawer
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      className={
        isEasierPlanning ? 'md:mx-auto md:max-w-xl md:rounded-t-2xl' : undefined
      }
      title={
        titleMark ? (
          <div className='flex items-center gap-3'>
            {titleMark}
            <h2
              ref={takeDialogTitleId}
              className='min-w-0 text-2xl font-semibold'
            >
              {title}
            </h2>
          </div>
        ) : (
          title
        )
      }
      showCloseButton={true}
      footer={getFooter()}
    >
      <div className='space-y-4'>
        {lead}
        {imageUrl && (
          <FallbackImage
            src={imageUrl}
            alt=''
            className='aspect-video max-h-36 w-full rounded-lg object-cover'
          />
        )}
        <div className='space-y-2'>{children}</div>
        {hasMoreActions && (
          <div className='border-border divide-border divide-y rounded-xl border'>
            {canLinkExpense && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() =>
                  leaveThen(() => {
                    onClose();
                    startLinkExpense(expenseTarget.getSubject());
                  })
                }
              >
                <Receipt className='text-muted-foreground h-4 w-4' />
                Link or add an expense
              </Button>
            )}
            {canLinkTodo && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() =>
                  leaveThen(() => {
                    onClose();
                    startLinkChecklist(expenseTarget.getSubject());
                  })
                }
              >
                <ListChecks className='text-muted-foreground h-4 w-4' />
                Link or add a to-do
              </Button>
            )}
            {onChooseMark && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => onChooseMark()}
              >
                <SmilePlus className='text-muted-foreground h-4 w-4' />
                Choose a mark
              </Button>
            )}
            {onChangeTime && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => onChangeTime()}
              >
                <Clock className='text-muted-foreground h-4 w-4' />
                Change time
              </Button>
            )}
            {onMoveToDay && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => onMoveToDay()}
              >
                <CalendarDays className='text-muted-foreground h-4 w-4' />
                Move to another day
              </Button>
            )}
            {onSuggest && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => leaveThen(onSuggest)}
              >
                <MessageSquarePlus className='text-muted-foreground h-4 w-4' />
                Suggest a change
              </Button>
            )}
            {onStack && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => leaveThen(onStack)}
              >
                <Layers className='text-muted-foreground h-4 w-4' />
                {stackLabel}
              </Button>
            )}
            {onArchive && (
              <Button
                type='button'
                variant='tertiary'
                className='h-10 w-full justify-start gap-3 px-3 text-sm font-normal'
                onClick={() => leaveThen(onArchive)}
              >
                <Archive className='text-muted-foreground h-4 w-4' />
                {archiveLabel}
              </Button>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}

export default PlaceDetailsDrawer;
