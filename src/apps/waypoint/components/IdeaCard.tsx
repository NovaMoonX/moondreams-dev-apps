import { Badge } from '@moondreamsdev/dreamer-ui/components';
import { join } from '@moondreamsdev/dreamer-ui/utils';
import { CalendarDays } from 'lucide-react';
import { Fragment, type MouseEvent } from 'react';

import { useLongPress } from '@/hooks/useLongPress';
import type { CompareStanding } from '@/lib/compare/rank';
import { useUserInfo } from '@/hooks/useUserInfo';
import SelectCheck from '@apps/waypoint/components/SelectCheck';
import IdeaDetailsOverlay, {
  type IdeaAnchor,
  type IdeaOpenProps,
} from '@apps/waypoint/components/IdeaDetailsOverlay';
import IdeaVoteButton from '@apps/waypoint/components/IdeaVoteButton';
import {
  IDEA_TYPE_CHIP_CLASSES,
  IDEA_TYPE_LABELS,
} from '@apps/waypoint/constants';
import type { StayCriterion, TripIdea, TripSpace } from '@apps/waypoint/types';
import {
  getIdeaTags,
  getIdeaTimingSummary,
} from '@apps/waypoint/utils/ideaLabels';
import WaypointMark from '@apps/waypoint/components/WaypointMark';
import { toMark } from '@apps/waypoint/marks';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import {
  getFactsTypedBy,
  getListingSite,
  getStayNightsLabel,
  getStayPriceMeta,
} from '@apps/waypoint/utils/stayCandidate';
import {
  getFactsLine,
  getStandingLine,
} from '@apps/waypoint/utils/stayCriteria';

interface IdeaCardProps {
  trip: TripSpace;
  idea: TripIdea;
  currentUserId: string;
  /** Where the idea landed once it is on the plan ("On the plan · Fri 7:30 PM"). */
  planLine?: string | null;
  /** A stay idea's standing against what matters to the group, from the ranking that placed it. */
  stayRank?: { standing: CompareStanding; criteria: StayCriterion[] };
  /** Present on an idea that can be picked with others; a press and hold starts the picking. */
  selection?: {
    isActive: boolean;
    isSelected: boolean;
    onToggle: () => void;
    onHold: () => void;
  };
}

function IdeaCard({
  trip,
  idea,
  currentUserId,
  planLine = null,
  stayRank,
  selection,
}: IdeaCardProps) {
  const press = useLongPress(() => selection?.onHold());
  const adderInfo = useUserInfo(idea.addedByUid);
  const adderName = adderInfo?.displayName || 'Someone';
  const timing = getIdeaTimingSummary(trip, idea);
  const tags = getIdeaTags(idea);
  const { stay } = idea;
  const stayNightsLine =
    stay === null
      ? null
      : [getStayNightsLabel(trip, stay), getListingSite(idea.linkUrl)]
          .filter(Boolean)
          .join(' · ');

  const factsTyper = useUserInfo(
    stay === null ? null : getFactsTypedBy(stay.candidate),
  );
  const priceMeta = stay === null ? null : getStayPriceMeta(trip, stay);
  const standingParts =
    stay === null || stayRank === undefined
      ? []
      : getStandingLine(stayRank.standing, stayRank.criteria);
  const factsLine =
    stay === null || stayRank === undefined
      ? null
      : getFactsLine(
          trip,
          stay,
          stayRank.criteria,
          factsTyper === null
            ? null
            : getMemberFirstName(factsTyper.displayName, 'Someone'),
        );

  const isShortlisted =
    stay !== null &&
    stayRank !== undefined &&
    planLine === null &&
    stay.candidate.isShortlisted;
  const isSelecting = selection?.isActive === true;
  const isPicked = selection?.isSelected === true;

  const getTriggerProps = (openProps: IdeaOpenProps): IdeaOpenProps =>
    selection === undefined
      ? openProps
      : {
          ...openProps,
          'aria-label': isSelecting
            ? `${isPicked ? 'Deselect' : 'Select'} ${idea.title}`
            : openProps['aria-label'],
          onKeyDown: (keyEvent) => {
            if (!isSelecting) return openProps.onKeyDown(keyEvent);
            if (
              keyEvent.target !== keyEvent.currentTarget ||
              (keyEvent.key !== 'Enter' && keyEvent.key !== ' ')
            )
              return;
            keyEvent.preventDefault();
            selection.onToggle();
          },
        };

  const handleClick = (
    openProps: IdeaOpenProps,
    clickEvent: MouseEvent<HTMLElement>,
  ) => {
    if (selection === undefined) return openProps.onClick();
    press.onClick(clickEvent);
    if (clickEvent.defaultPrevented) return;
    if (!isSelecting) return openProps.onClick();
    const control =
      clickEvent.target instanceof Element
        ? clickEvent.target.closest('button, a, input, textarea')
        : null;
    if (control === null || control === clickEvent.currentTarget)
      selection.onToggle();
  };

  const renderCard = (openProps: IdeaOpenProps, anchor: IdeaAnchor) => (
    <div
      {...getTriggerProps(openProps)}
      {...(selection === undefined ? {} : press)}
      onClick={(clickEvent) => handleClick(openProps, clickEvent)}
      aria-pressed={isSelecting ? isPicked : undefined}
      className={join(
        'border-border bg-card cursor-pointer space-y-2 rounded-xl border p-3',
        isSelecting && isPicked && 'border-primary',
      )}
    >
      <div className='flex items-start justify-between gap-3'>
        <div className='flex min-w-0 items-start gap-2.5'>
          {isSelecting && <SelectCheck isSelected={isPicked} />}
          <span
            className={join(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm',
              IDEA_TYPE_CHIP_CLASSES[idea.ideaType],
            )}
            title={IDEA_TYPE_LABELS[idea.ideaType]}
          >
            <WaypointMark
              mark={toMark('idea', idea.ideaType)}
              className='h-3.5 w-3.5'
            />
          </span>
          {anchor(
            <div className='min-w-0'>
              <p className='font-medium'>{idea.title}</p>
              {stay !== null && (
                <>
                  {standingParts.length > 0 && (
                    <p className='mt-0.5 text-sm font-medium'>
                      {standingParts.map((part, index) => (
                        <Fragment key={`${index}-${part}`}>
                          {index > 0 && '\u00A0· '}
                          <span
                            className={
                              part.length <= 24
                                ? 'whitespace-nowrap'
                                : undefined
                            }
                          >
                            {part}
                          </span>
                        </Fragment>
                      ))}
                    </p>
                  )}
                  <p
                    className={
                      standingParts.length > 0
                        ? 'text-muted-foreground text-sm'
                        : 'mt-0.5 text-sm font-medium'
                    }
                  >
                    {priceMeta}
                  </p>
                  {factsLine !== null && (
                    <p className='text-muted-foreground text-xs'>{factsLine}</p>
                  )}
                  <p className='text-muted-foreground text-xs'>
                    {stayNightsLine}
                  </p>
                </>
              )}
              {timing && (
                <p className='mt-0.5 flex items-center gap-1.5 text-sm font-medium'>
                  <CalendarDays className='text-primary h-3.5 w-3.5 shrink-0' />
                  {timing}
                </p>
              )}
              <p className='text-muted-foreground truncate text-xs'>
                {isShortlisted && 'Shortlisted · '}Suggested by {adderName}
              </p>
              {planLine && (
                <p className='text-muted-foreground mt-0.5 text-xs font-medium'>
                  {planLine}
                </p>
              )}
            </div>,
          )}
        </div>
        <span onClick={(clickEvent) => clickEvent.stopPropagation()}>
          <IdeaVoteButton
            trip={trip}
            idea={idea}
            currentUserId={currentUserId}
          />
        </span>
      </div>
      {tags.length > 0 && (
        <div className='flex flex-wrap gap-1.5'>
          {tags.map((tag) => (
            <Badge key={tag} variant='muted' outline>
              {tag}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <IdeaDetailsOverlay
      trip={trip}
      idea={idea}
      currentUserId={currentUserId}
      renderTrigger={renderCard}
    />
  );
}

export default IdeaCard;
