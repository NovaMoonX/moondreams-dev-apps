import { useState } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { CalendarDays, StickyNote, Sun, Utensils, X } from 'lucide-react';

import AddFieldChips, { RemovableField } from '@/components/forms/AddFieldChips';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import { MultiPillGroup, PillGroup } from '@/components/PillGroup';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useIsGateOpen } from '@/hooks/useFeatureGates';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { pageContentQueryOptions } from '@/lib/pageContent/pageContentQueries';
import { useAppSelector } from '@/store';
import { selectIsIdeaOnItinerary } from '@apps/waypoint/store/selectors';
import { getDayOptions } from '@/utils/dateRangeUtils';
import { getErrorMessage } from '@/utils/errorUtils';
import { toWebLink } from '@/utils/urlUtils';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import StayIdeaFields from '@apps/waypoint/components/StayIdeaFields';
import { useStayIdeaDraft } from '@apps/waypoint/hooks/useStayIdeaDraft';
import {
  ACTIVITY_SETTING_LABELS,
  IDEA_GROUP_LABELS,
  IDEA_TYPE_LABELS,
  IDEA_TYPES,
  PLACE_IDEA_TYPES,
  TIME_BLOCK_LABELS,
  TIME_BLOCKS,
} from '@apps/waypoint/constants';
import type {
  ActivitySetting,
  IdeaDetails,
  IdeaType,
  StayIdeaDetails,
  TimeBlock,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';

interface Reveal<T> {
  enabled: boolean;
  value: T;
}

interface IdeaExtras {
  details: Reveal<{ cuisines: string; settings: ActivitySetting[] }>;
  when: Reveal<{ days: number[]; blocks: TimeBlock[] }>;
  note: Reveal<string>;
}

interface SharedFields {
  link: string;
  title: string;
  isTitleEdited: boolean;
}

export interface IdeaFormFields {
  ideaType: IdeaType;
  title: string;
  linkUrl: string | null;
  notes: string | null;
  ideaDetails: IdeaDetails | null;
  stay: StayIdeaDetails | null;
}

interface IdeaFormModalProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  defaultType: IdeaType;
  canPost: boolean;
  idea?: TripIdea | null;
  isSubmitting?: boolean;
  onSubmit: (fields: IdeaFormFields) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

const PAGE_TIMEOUT_MS = 6000;

const ideaPageQuery = (url: string) =>
  pageContentQueryOptions({ url, include: ['meta'] }, { timeoutMs: PAGE_TIMEOUT_MS });

const NAME_PLACEHOLDERS: Record<IdeaType, string> = {
  RESTAURANT: 'Ichiran Ramen',
  ACTIVITY: 'Rattlesnake Ledge hike',
  STAY: 'Arcadia house',
};

const getTypeOptions = (types: readonly IdeaType[], hasEmoji: boolean, isEasierPlanning: boolean) =>
  types.map((value) => ({
    value,
    label: isEasierPlanning && value === 'RESTAURANT' ? IDEA_GROUP_LABELS.RESTAURANT : IDEA_TYPE_LABELS[value],
    ...getPillMark(toMark('idea', value), hasEmoji),
  }));

const getKindChoices = (idea: TripIdea | null, hasStays: boolean): readonly IdeaType[] => {
  if (idea?.ideaType === 'STAY') return ['STAY'];
  if (idea) return PLACE_IDEA_TYPES;
  return hasStays ? IDEA_TYPES : PLACE_IDEA_TYPES;
};

const EMPTY_EXTRAS: IdeaExtras = {
  details: { enabled: false, value: { cuisines: '', settings: [] } },
  when: { enabled: false, value: { days: [], blocks: [] } },
  note: { enabled: false, value: '' },
};

const parseCuisines = (value: string) =>
  value
    .split(',')
    .map((cuisine) => cuisine.trim())
    .filter(Boolean)
    .filter(
      (cuisine, index, all) =>
        all.findIndex((other) => other.toLowerCase() === cuisine.toLowerCase()) === index,
    );

const getInitialExtras = (idea: TripIdea | null): IdeaExtras => {
  if (!idea || idea.ideaType === 'STAY') {
    return EMPTY_EXTRAS;
  }

  const details = idea.ideaDetails;
  const days = details?.suggestedDays ?? [];
  const blocks = details?.suggestedTimeBlocks ?? [];
  const cuisines = details && 'cuisines' in details ? details.cuisines.join(', ') : '';
  const settings = details && 'settings' in details ? details.settings : [];
  return {
    details: {
      enabled: cuisines !== '' || settings.length > 0,
      value: { cuisines, settings },
    },
    when: { enabled: days.length > 0 || blocks.length > 0, value: { days, blocks } },
    note: { enabled: idea.notes !== null, value: idea.notes ?? '' },
  };
};

const getIdeaDetails = (ideaType: IdeaType, extras: IdeaExtras): IdeaDetails => {
  const when = extras.when.enabled
    ? { suggestedDays: extras.when.value.days, suggestedTimeBlocks: extras.when.value.blocks }
    : { suggestedDays: [], suggestedTimeBlocks: [] };
  if (ideaType === 'RESTAURANT') {
    return {
      ...when,
      cuisines: extras.details.enabled ? parseCuisines(extras.details.value.cuisines) : [],
    };
  }
  return { ...when, settings: extras.details.enabled ? extras.details.value.settings : [] };
};

interface IdeaExtrasFieldsProps {
  extras: IdeaExtras;
  isRestaurant: boolean;
  trip: TripSpace;
  onChange: (extras: IdeaExtras) => void;
}

function IdeaExtrasFields({ extras, isRestaurant, trip, onChange }: IdeaExtrasFieldsProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const isPhone = useMediaQuery().isBelow('sm');
  const detailsLabel = isRestaurant ? 'Cuisine' : isPhone ? 'Setting' : 'Indoor / outdoor';
  const whenLabel = isPhone ? 'Window' : 'Best day or time';
  const chips = [
    {
      key: 'details',
      label: detailsLabel,
      icon: isRestaurant ? <Utensils className='h-4 w-4' /> : <Sun className='h-4 w-4' />,
    },
    { key: 'when', label: whenLabel, icon: <CalendarDays className='h-4 w-4' /> },
    { key: 'note', label: 'Note', icon: <StickyNote className='h-4 w-4' /> },
  ].filter((chip) => !extras[chip.key as keyof IdeaExtras].enabled);

  const reveal = (key: string) =>
    onChange({ ...extras, [key]: { ...extras[key as keyof IdeaExtras], enabled: true } });
  const remove = (key: keyof IdeaExtras) => onChange({ ...extras, [key]: EMPTY_EXTRAS[key] });

  return (
    <div className='space-y-4'>
      {extras.details.enabled && (
        <RemovableField
          label={detailsLabel}
          removeLabel={`Remove ${detailsLabel.toLowerCase()}`}
          onRemove={() => remove('details')}
        >
          {isRestaurant ? (
            <Input
              variant='outline'
              placeholder='Ramen, Japanese'
              value={extras.details.value.cuisines}
              onChange={(changeEvent) =>
                onChange({
                  ...extras,
                  details: {
                    ...extras.details,
                    value: { ...extras.details.value, cuisines: changeEvent.target.value },
                  },
                })
              }
            />
          ) : (
            <MultiPillGroup
              label='Indoor or outdoor'
              options={(Object.keys(ACTIVITY_SETTING_LABELS) as ActivitySetting[]).map((setting) => ({
                value: setting,
                label: ACTIVITY_SETTING_LABELS[setting],
                ...getPillMark(toMark('misc', setting === 'INDOOR' ? 'INDOOR' : 'OUTDOOR'), hasEmoji),
              }))}
              values={extras.details.value.settings}
              onChange={(settings) =>
                onChange({
                  ...extras,
                  details: { ...extras.details, value: { ...extras.details.value, settings } },
                })
              }
            />
          )}
        </RemovableField>
      )}
      {extras.when.enabled && (
        <RemovableField
          label={whenLabel}
          removeLabel={`Remove ${whenLabel.toLowerCase()}`}
          onRemove={() => remove('when')}
        >
          <div className='space-y-3'>
            <MultiPillGroup
              label='Best days'
              options={getDayOptions(trip.startDate, trip.endDate).map(({ value, label }) => ({
                value,
                label,
              }))}
              values={extras.when.value.days.map(String)}
              onChange={(days) =>
                onChange({
                  ...extras,
                  when: { ...extras.when, value: { ...extras.when.value, days: days.map(Number) } },
                })
              }
            />
            <MultiPillGroup
              label='Best time of day'
              options={TIME_BLOCKS.map((block) => ({
                value: block,
                label: TIME_BLOCK_LABELS[block],
                ...getPillMark(toMark('timeBlock', block), hasEmoji),
              }))}
              values={extras.when.value.blocks}
              onChange={(blocks) =>
                onChange({ ...extras, when: { ...extras.when, value: { ...extras.when.value, blocks } } })
              }
            />
          </div>
        </RemovableField>
      )}
      {extras.note.enabled && (
        <RemovableField label='Note' removeLabel='Remove note' onRemove={() => remove('note')}>
          <Textarea
            rows={2}
            variant='outline'
            value={extras.note.value}
            onChange={(changeEvent) =>
              onChange({ ...extras, note: { enabled: true, value: changeEvent.target.value } })
            }
          />
        </RemovableField>
      )}
      <AddFieldChips chips={chips} onAdd={reveal} />
    </div>
  );
}

function IdeaFormModal({
  isOpen,
  trip,
  currentUserId,
  defaultType,
  canPost,
  idea = null,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: IdeaFormModalProps) {
  const hasEmoji = useWaypointOwnEmoji();
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const kinds = getKindChoices(idea, isEasierPlanning);
  const { confirm } = useActionModal();
  const isOnItinerary = useAppSelector((state) => idea !== null && selectIsIdeaOnItinerary(state, idea));
  const wantedKind = idea?.ideaType ?? defaultType;
  const [initialKind] = useState<IdeaType>(() => (kinds.includes(wantedKind) ? wantedKind : kinds[0]));
  const [kind, setKind] = useState<IdeaType>(initialKind);
  const [initialShared] = useState<SharedFields>(() => ({
    link: idea?.linkUrl ?? '',
    title: idea?.title ?? '',
    isTitleEdited: idea !== null,
  }));
  const [shared, setShared] = useState(initialShared);
  const [initialExtras] = useState(() => getInitialExtras(idea));
  const [extras, setExtras] = useState(initialExtras);
  const [error, setError] = useState<string | null>(null);

  const preview = useLinkPreview(shared.link, { getQueryOptions: ideaPageQuery });
  const link = shared.link.trim() === '' ? null : toWebLink(shared.link);
  const stay = useStayIdeaDraft(trip, idea, currentUserId, link);
  const isStay = kind === 'STAY';
  const shownTitle = shared.isTitleEdited ? shared.title : (preview?.title ?? shared.title);
  const isLinkValid = shared.link.trim() === '' || link !== null;
  const isComplete = shownTitle.trim() !== '' && isLinkValid && (!isStay || stay.isValid);

  const isDirty =
    kind !== initialKind ||
    JSON.stringify(shared) !== JSON.stringify(initialShared) ||
    (isStay ? stay.isDirty : JSON.stringify(extras) !== JSON.stringify(initialExtras));
  const requestClose = useDiscardGuard({ isDirty, isBusy: isSubmitting, onClose });

  const patchShared = (next: Partial<SharedFields>) =>
    setShared((current) => ({ ...current, ...next }));

  const handleDelete = async () => {
    if (!onDelete || !idea) {
      return;
    }

    const confirmed = await confirm({
      title: 'Delete idea',
      message:
        isOnItinerary
          ? `Delete "${idea.title}"? It's already on the itinerary, and that event stays exactly as it is.`
          : `Delete "${idea.title}"? This action cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) {
      return;
    }

    try {
      await onDelete();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this idea.'));
    }
  };

  const handleSubmit = async () => {
    setError(null);
    const fields: IdeaFormFields = isStay
      ? {
          ideaType: 'STAY',
          title: shownTitle.trim(),
          linkUrl: link,
          notes: stay.notes,
          ideaDetails: null,
          stay: stay.toStay(Date.now()),
        }
      : {
          ideaType: kind,
          title: shownTitle.trim(),
          linkUrl: link,
          notes: extras.note.enabled ? extras.note.value.trim() || null : null,
          ideaDetails: getIdeaDetails(kind, extras),
          stay: null,
        };
    try {
      await onSubmit(fields);
    } catch (submitError) {
      setError(getErrorMessage(submitError, idea ? 'Unable to save this idea.' : 'Unable to add this idea.'));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title={idea ? 'Idea' : 'Add an idea'}>
      <form
        className='space-y-4'
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          void handleSubmit();
        }}
      >
        {kinds.length > 1 && (
          <div className='space-y-2'>
            <Label>What kind of idea?</Label>
            <PillGroup
              label='Kind of idea'
              options={getTypeOptions(kinds, hasEmoji, isEasierPlanning)}
              value={kind}
              onChange={(value) => setKind(value as IdeaType)}
            />
          </div>
        )}
        <div className='space-y-2'>
          <Label>Name</Label>
          <Input
            variant='outline'
            aria-label='Name'
            placeholder={NAME_PLACEHOLDERS[kind]}
            value={shownTitle}
            onChange={(changeEvent) => patchShared({ title: changeEvent.target.value, isTitleEdited: true })}
          />
        </div>
        <div className='space-y-2'>
          <div className='flex items-center justify-between gap-2'>
            <Label>Link</Label>
            {shared.link !== '' && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className="relative h-7 shrink-0 gap-1 px-2 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                onClick={() => patchShared({ link: '' })}
              >
                <X className='h-3.5 w-3.5' aria-hidden='true' />
                Clear
              </Button>
            )}
          </div>
          <Input
            variant='outline'
            aria-label='Link'
            placeholder={isStay ? 'Paste a listing link' : 'Paste a link (optional)'}
            value={shared.link}
            errorMessage={isLinkValid ? undefined : 'Enter a valid link, like https://example.com.'}
            onChange={(changeEvent) => patchShared({ link: changeEvent.target.value })}
          />
          {preview && <LinkPreviewCard preview={preview} />}
        </div>
        {isStay ? (
          <StayIdeaFields trip={trip} draft={stay} />
        ) : (
          <IdeaExtrasFields
            extras={extras}
            isRestaurant={kind === 'RESTAURANT'}
            trip={trip}
            onChange={setExtras}
          />
        )}
        {!canPost && (
          <p className='text-muted-foreground text-sm'>Only members of this trip can add ideas.</p>
        )}
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
        <ModalFooterActions
          leftActions={
            idea &&
            onDelete && <DeleteIconButton onClick={() => void handleDelete()} disabled={isSubmitting} />
          }
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose} disabled={isSubmitting}>
              Cancel
            </Button>
          }
          rightActions={
            <Button type='submit' loading={isSubmitting} disabled={isSubmitting || !isComplete || !canPost}>
              {idea ? 'Save' : 'Add idea'}
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default IdeaFormModal;
