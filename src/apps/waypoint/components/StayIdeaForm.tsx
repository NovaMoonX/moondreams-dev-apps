import { useState } from 'react';

import {
  Button,
  Input,
  Label,
  Textarea,
} from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';
import { X } from 'lucide-react';

import { useIsGateOpen } from '@/hooks/useFeatureGates';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import LinkPreviewCard from '@/components/LinkPreviewCard';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import { PillGroup } from '@/components/PillGroup';
import SegmentedControl from '@/components/SegmentedControl';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useLinkPreview } from '@/hooks/useLinkPreview';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import type { ComparePlace, ComparePricePeriod } from '@/lib/compare/types';
import { pageContentQueryOptions } from '@/lib/pageContent/pageContentQueries';
import { getErrorMessage } from '@/utils/errorUtils';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';
import { toWebLink } from '@/utils/urlUtils';
import type { IdeaFormFields } from '@apps/waypoint/components/IdeaFormModal';
import type {
  StayIdeaDetails,
  TripIdea,
  TripSpace,
} from '@apps/waypoint/types';
import {
  applyTypedFacts,
  emptyStay,
  getAllNightsLabel,
  getNightOptionLabel,
  getStayFactValue,
  getStayPriceLine,
  getTripNightCount,
  STAY_FACT_KEYS,
  STAY_FACT_LABELS,
  type StayFactKey,
} from '@apps/waypoint/utils/stayCandidate';

const PAGE_TIMEOUT_MS = 6000;
const FACT_PATTERN = /^\d{1,2}$/;

const ideaPageQuery = (url: string) =>
  pageContentQueryOptions(
    { url, include: ['meta'] },
    { timeoutMs: PAGE_TIMEOUT_MS },
  );

type NightsChoice = 'ALL' | 'SOME';

interface StayFormValues {
  link: string;
  title: string;
  isTitleEdited: boolean;
  nights: NightsChoice;
  firstNight: number;
  lastNight: number;
  price: string;
  period: ComparePricePeriod;
  area: string;
  location: ComparePlace | null;
  facts: Record<StayFactKey, string>;
  notes: string;
}

const getInitialValues = (
  trip: TripSpace,
  idea: TripIdea | null,
): StayFormValues => {
  const nightCount = getTripNightCount(trip);
  const stay = idea?.stay ?? null;
  const first = stay?.firstNightIndex ?? 0;
  const last = stay?.lastNightIndex ?? nightCount - 1;
  const isSome =
    stay !== null &&
    (stay.firstNightIndex !== null || stay.lastNightIndex !== null);
  return {
    link: idea?.linkUrl ?? '',
    title: idea?.title ?? '',
    isTitleEdited: idea !== null,
    nights: isSome ? 'SOME' : 'ALL',
    firstNight: Math.min(first, nightCount - 1),
    lastNight: Math.min(Math.max(last, first), nightCount - 1),
    price: centsToInputValue(stay?.candidate.priceMinor ?? null),
    period: stay?.candidate.pricePeriod ?? 'TOTAL',
    area: stay?.candidate.location?.label ?? '',
    location: stay?.candidate.location ?? null,
    facts: Object.fromEntries(
      STAY_FACT_KEYS.map((key) => [
        key,
        String(
          stay === null ? '' : (getStayFactValue(stay.candidate, key) ?? ''),
        ),
      ]),
    ) as Record<StayFactKey, string>,
    notes: idea?.notes ?? '',
  };
};

const PERIOD_OPTIONS = [
  { value: 'TOTAL', label: 'Total' },
  { value: 'PER_UNIT', label: 'A night' },
] as const;

interface StayIdeaFormProps {
  isOpen: boolean;
  trip: TripSpace;
  currentUserId: string;
  canPost: boolean;
  idea?: TripIdea | null;
  isSubmitting?: boolean;
  onSubmit: (fields: IdeaFormFields) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
  onClose: () => void;
}

function StayIdeaForm({
  isOpen,
  trip,
  currentUserId,
  canPost,
  idea = null,
  isSubmitting = false,
  onSubmit,
  onDelete,
  onClose,
}: StayIdeaFormProps) {
  const isEasierPlanning = useIsGateOpen('waypoint', 'easier-planning');
  const { confirm } = useActionModal();
  const [initial] = useState(() => getInitialValues(trip, idea));
  const [values, setValues] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const nightCount = getTripNightCount(trip);
  const preview = useLinkPreview(values.link, {
    getQueryOptions: ideaPageQuery,
  });
  const previewTitle = preview?.title ?? null;

  const isDirty = JSON.stringify(values) !== JSON.stringify(initial);
  const requestClose = useDiscardGuard({
    isDirty,
    isBusy: isSubmitting,
    onClose,
  });

  const patch = (next: Partial<StayFormValues>) =>
    setValues((current) => ({ ...current, ...next }));
  const shownTitle = values.isTitleEdited
    ? values.title
    : (previewTitle ?? values.title);
  const link = values.link.trim() === '' ? null : toWebLink(values.link);
  const isLinkValid = values.link.trim() === '' || link !== null;
  const priceMinor =
    values.price.trim() === '' ? null : parseMoneyToCents(values.price);
  const isPriceValid = values.price.trim() === '' || priceMinor !== null;
  const areFactsValid = STAY_FACT_KEYS.every(
    (key) => values.facts[key] === '' || FACT_PATTERN.test(values.facts[key]),
  );
  const isComplete =
    shownTitle.trim() !== '' && isLinkValid && isPriceValid && areFactsValid;

  const base = idea?.stay ?? emptyStay(link);
  const isSome = values.nights === 'SOME' && nightCount > 1;
  const pricedStay: StayIdeaDetails = {
    candidate: {
      ...base.candidate,
      linkUrl: link,
      priceMinor,
      pricePeriod: priceMinor === null ? null : values.period,
      currency: base.candidate.currency ?? trip.defaultCurrency ?? 'USD',
      location: values.location,
    },
    firstNightIndex: isSome ? values.firstNight : null,
    lastNightIndex: isSome ? values.lastNight : null,
  };
  const getStay = (now: number): StayIdeaDetails => ({
    ...pricedStay,
    candidate: {
      ...pricedStay.candidate,
      facts: applyTypedFacts(
        base.candidate.facts,
        Object.fromEntries(
          STAY_FACT_KEYS.map((key) => [
            key,
            values.facts[key] === '' ? null : Number(values.facts[key]),
          ]),
        ) as Record<StayFactKey, number | null>,
        currentUserId,
        now,
      ),
    },
  });

  const workedLine =
    priceMinor === null || priceMinor === 0
      ? null
      : getStayPriceLine(trip, pricedStay);

  const handleDelete = async () => {
    if (!onDelete || !idea) return;
    const confirmed = await confirm({
      title: 'Delete idea',
      message: `Delete "${idea.title}"? This action cannot be undone.`,
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await onDelete();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this idea.'));
    }
  };

  const handleSubmit = async () => {
    setError(null);
    try {
      await onSubmit({
        ideaType: 'STAY',
        title: shownTitle.trim(),
        linkUrl: link,
        notes: values.notes.trim() || null,
        ideaDetails: null,
        stay: getStay(Date.now()),
      });
    } catch (submitError) {
      setError(
        getErrorMessage(
          submitError,
          idea ? 'Unable to save this stay.' : 'Unable to post this stay.',
        ),
      );
    }
  };

  const nightOptions = Array.from({ length: nightCount }, (_, index) => ({
    value: String(index),
    label: getNightOptionLabel(trip, index),
  }));

  return (
    <FormSheet isOpen={isOpen} onClose={requestClose} title='Stay idea'>
      <form
        className='space-y-4'
        onSubmit={(submitEvent) => {
          submitEvent.preventDefault();
          void handleSubmit();
        }}
      >
        <div className='space-y-2'>
          <div className='flex items-center justify-between gap-2'>
            <Label>Link</Label>
            {values.link !== '' && (
              <Button
                type='button'
                variant='tertiary'
                size='sm'
                className="relative h-7 shrink-0 gap-1 px-2 text-xs before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-['']"
                onClick={() => patch({ link: '' })}
              >
                <X className='h-3.5 w-3.5' aria-hidden='true' />
                Clear
              </Button>
            )}
          </div>
          <Input
            variant='outline'
            aria-label='Listing link'
            placeholder='Paste a listing link'
            value={values.link}
            errorMessage={
              isLinkValid
                ? undefined
                : 'Enter a valid link, like https://example.com.'
            }
            onChange={(changeEvent) =>
              patch({ link: changeEvent.target.value })
            }
          />
          {preview && <LinkPreviewCard preview={preview} />}
        </div>
        <div className='space-y-2'>
          <Label>Name</Label>
          <Input
            variant='outline'
            aria-label='Name'
            placeholder='Arcadia house'
            value={shownTitle}
            onChange={(changeEvent) =>
              patch({ title: changeEvent.target.value, isTitleEdited: true })
            }
          />
        </div>
        <div className='space-y-2'>
          <Label>Which nights?</Label>
          {nightCount > 1 ? (
            <PillGroup
              label='Which nights'
              options={[
                { value: 'ALL', label: getAllNightsLabel(nightCount) },
                { value: 'SOME', label: 'Just some nights' },
              ]}
              value={values.nights}
              onChange={(nights) => patch({ nights })}
            />
          ) : (
            <p className='text-muted-foreground text-sm'>
              The trip is one night, so this stay covers it.
            </p>
          )}
          {values.nights === 'SOME' && nightCount > 1 && (
            <div className='space-y-3'>
              <p className='text-muted-foreground text-sm'>First night</p>
              <PillGroup
                label='First night'
                options={nightOptions}
                value={String(values.firstNight)}
                onChange={(value) =>
                  patch({
                    firstNight: Number(value),
                    lastNight: Math.max(values.lastNight, Number(value)),
                  })
                }
              />
              <p className='text-muted-foreground pt-1 text-sm'>Last night</p>
              <PillGroup
                label='Last night'
                options={nightOptions.filter(
                  (option) => Number(option.value) >= values.firstNight,
                )}
                value={String(values.lastNight)}
                onChange={(value) => patch({ lastNight: Number(value) })}
              />
            </div>
          )}
        </div>
        <div className='space-y-2'>
          <Label>Price</Label>
          <MoneyInput
            variant='outline'
            ariaLabel='Price'
            placeholder='0.00'
            value={values.price}
            onChange={(price) => patch({ price })}
          />
          <SegmentedControl
            label='What the price covers'
            options={PERIOD_OPTIONS}
            value={values.period}
            onChange={(period) => patch({ period })}
          />
          {workedLine && (
            <p className='text-muted-foreground text-sm'>{workedLine}</p>
          )}
        </div>
        {isEasierPlanning && (
          <PlaceAutocompleteInput
            label='Area'
            placeholder='Neighbourhood or address'
            value={values.area}
            bias={
              trip.city === null
                ? undefined
                : {
                    latitude: trip.city.latitude,
                    longitude: trip.city.longitude,
                  }
            }
            onChange={(area) =>
              patch({
                area,
                location:
                  area === values.location?.label ? values.location : null,
              })
            }
            onSelect={(result) =>
              patch({
                area: result.name,
                location: {
                  label: result.name,
                  placeId: result.place.placeId,
                  latitude: result.latitude,
                  longitude: result.longitude,
                },
              })
            }
          />
        )}
        <div className='space-y-2'>
          <Label>What the listing says (all optional)</Label>
          <div className='grid grid-cols-2 gap-3'>
            {STAY_FACT_KEYS.map((key) => (
              <div key={key} className='space-y-1'>
                <p className='text-muted-foreground text-xs'>
                  {STAY_FACT_LABELS[key]}
                </p>
                <Input
                  variant='outline'
                  type='text'
                  inputMode='numeric'
                  aria-label={STAY_FACT_LABELS[key]}
                  value={values.facts[key]}
                  errorMessage={
                    values.facts[key] === '' ||
                    FACT_PATTERN.test(values.facts[key])
                      ? undefined
                      : 'Use a whole number'
                  }
                  onChange={(changeEvent) =>
                    patch({
                      facts: {
                        ...values.facts,
                        [key]: changeEvent.target.value.trim(),
                      },
                    })
                  }
                />
              </div>
            ))}
          </div>
        </div>
        <div className='space-y-2'>
          <Label>Note</Label>
          <Textarea
            rows={2}
            variant='outline'
            value={values.notes}
            onChange={(changeEvent) =>
              patch({ notes: changeEvent.target.value })
            }
          />
        </div>
        {!canPost && (
          <p className='text-muted-foreground text-sm'>
            Only members of this trip can add ideas.
          </p>
        )}
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
        <ModalFooterActions
          leftActions={
            idea &&
            onDelete && (
              <DeleteIconButton
                onClick={() => void handleDelete()}
                disabled={isSubmitting}
              />
            )
          }
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={requestClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='submit'
              loading={isSubmitting}
              disabled={isSubmitting || !isComplete || !canPost}
            >
              {idea ? 'Save' : 'Post'}
            </Button>
          }
        />
      </form>
    </FormSheet>
  );
}

export default StayIdeaForm;
