import { useState, type FormEvent, type ReactNode } from 'react';

import { Button, Input } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';
import { ChevronRight, SlidersHorizontal } from 'lucide-react';

import BackLink from '@/components/BackLink';
import DebugDetails from '@/components/DebugDetails';
import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import PlaceAutocompleteInput from '@/components/forms/PlaceAutocompleteInput';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import { PillGroup } from '@/components/PillGroup';
import Stepper from '@/components/Stepper';
import SuggestionChips from '@/components/SuggestionChips';
import { useUserInfo } from '@/hooks/useUserInfo';
import type {
  CompareCriterion,
  CompareTier,
  ComparePlace,
} from '@/lib/compare/types';
import type { PlaceSelectionResult } from '@/lib/places/types';
import { UNDO_WINDOW_MS } from '@/lib/undo';
import { useAppDispatch } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { centsToInputValue, parseMoneyToCents } from '@/utils/moneyUtils';
import {
  addStayCriterion,
  removeStayCriterion,
  restoreStayCriterion,
  updateStayCriterion,
  type StayCriterionFields,
} from '@apps/waypoint/store/actions/stayCriteriaActions';
import type { TripSpace } from '@apps/waypoint/types';
import { getMemberFirstName } from '@apps/waypoint/utils/memberNames';
import {
  canAddStayCriteria,
  canChangeStayCriterion,
  CRITERION_FACT_LABELS,
  getCriterionText,
  isCriterionFactKey,
  MAX_CRITERIA_LINE,
  MAX_STAY_CRITERIA,
  PRICE_SUGGESTION,
  STAY_CRITERION_WORDS,
  TIME_TO_WORD,
  type CriterionFactKey,
} from '@apps/waypoint/utils/stayCriteria';

type LimitWhat = CriterionFactKey | 'TIME_TO';

interface LimitDraft {
  what: LimitWhat | null;
  price: string;
  count: number;
  minutes: number;
  place: ComparePlace | null;
  placeText: string;
}

interface Failure {
  message: string;
  detail: string;
}

const toDetail = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

type View =
  { kind: 'LIST' } | { kind: 'LIMIT' } | { kind: 'CRITERION'; id: string };

const TIER_OPTIONS = [
  { value: 'MUST', label: 'Must' },
  { value: 'NICE', label: 'Nice' },
] as const;

const LIMIT_OPTIONS = [
  ...(['priceEach', 'sleeps', 'bedrooms', 'beds', 'bathrooms'] as const).map(
    (value) => ({ value, label: CRITERION_FACT_LABELS[value] }),
  ),
  { value: 'TIME_TO', label: TIME_TO_WORD },
] as const;

const emptyDraft = (what: LimitWhat | null): LimitDraft => ({
  what,
  price: '',
  count: 2,
  minutes: 20,
  place: null,
  placeText: '',
});

const draftFromCriterion = (criterion: CompareCriterion): LimitDraft => {
  const what: LimitWhat | null =
    criterion.kind === 'TIME_TO'
      ? 'TIME_TO'
      : isCriterionFactKey(criterion.factKey)
        ? criterion.factKey
        : null;
  const limit = criterion.limit ?? 0;
  return {
    what,
    price: what === 'priceEach' ? centsToInputValue(limit) : '',
    count: what === 'TIME_TO' || what === 'priceEach' ? 2 : limit,
    minutes: what === 'TIME_TO' ? limit : 20,
    place: criterion.place,
    placeText: criterion.place?.label ?? '',
  };
};

function readLimit(
  draft: LimitDraft,
  currency: string,
): { fields: Omit<StayCriterionFields, 'tier'> | null; reason: string | null } {
  const make = (
    kind: CompareCriterion['kind'],
    factKey: string | null,
    limit: number,
    place: ComparePlace | null,
  ) => ({
    fields: {
      kind,
      factKey,
      limit,
      place,
      text: getCriterionText(
        { kind, factKey, limit, place, text: '' },
        currency,
      ),
    },
    reason: null,
  });
  if (draft.what === null)
    return { fields: null, reason: 'Pick what to limit' };
  if (draft.what === 'TIME_TO') {
    return draft.place === null
      ? { fields: null, reason: 'Pick the place from the list' }
      : make('TIME_TO', null, draft.minutes, draft.place);
  }
  if (draft.what === 'priceEach') {
    const cents = parseMoneyToCents(draft.price);
    return cents === null || cents <= 0
      ? { fields: null, reason: 'Enter the most a night each' }
      : make('AT_MOST', 'priceEach', cents, null);
  }
  return make('AT_LEAST', draft.what, draft.count, null);
}

const toPlace = (result: PlaceSelectionResult): ComparePlace => ({
  label: result.name,
  placeId: result.place.placeId,
  latitude: result.latitude,
  longitude: result.longitude,
});

interface LimitFieldsProps {
  draft: LimitDraft;
  trip: TripSpace;
  onChange: (next: Partial<LimitDraft>) => void;
}

function LimitFields({ draft, trip, onChange }: LimitFieldsProps) {
  const { what } = draft;
  if (what === null) return null;
  if (what === 'priceEach') {
    return (
      <div className='space-y-2'>
        <p className='text-sm font-medium'>Up to</p>
        <MoneyInput
          variant='outline'
          ariaLabel='Most a night each'
          placeholder='0.00'
          value={draft.price}
          onChange={(price) => onChange({ price })}
        />
      </div>
    );
  }
  if (what === 'TIME_TO') {
    return (
      <div className='space-y-4'>
        <PlaceAutocompleteInput
          label='To where'
          placeholder='Downtown, a trailhead, the airport'
          value={draft.placeText}
          onChange={(placeText) =>
            onChange({
              placeText,
              place: placeText === draft.place?.label ? draft.place : null,
            })
          }
          bias={
            trip.city === null
              ? undefined
              : { latitude: trip.city.latitude, longitude: trip.city.longitude }
          }
          onSelect={(result) =>
            onChange({ place: toPlace(result), placeText: result.name })
          }
        />
        <div className='space-y-2'>
          <p className='text-sm font-medium'>At most, in minutes</p>
          <Stepper
            label='Minutes'
            value={draft.minutes}
            min={5}
            max={240}
            step={5}
            onChange={(minutes) => onChange({ minutes })}
          />
        </div>
      </div>
    );
  }
  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium'>At least</p>
      <Stepper
        label={CRITERION_FACT_LABELS[what]}
        value={draft.count}
        min={1}
        max={99}
        step={1}
        onChange={(count) => onChange({ count })}
      />
    </div>
  );
}

const TIER_HINT =
  'Must: stays that miss it drop to the bottom. Nice: helps break a tie.';

interface TierFieldProps {
  value: CompareTier | null;
  onChange: (tier: CompareTier) => void;
}

function TierField({ value, onChange }: TierFieldProps) {
  return (
    <div className='space-y-2'>
      <p className='text-sm font-medium'>How much does it matter?</p>
      <PillGroup
        label='How much does it matter'
        options={TIER_OPTIONS}
        value={value}
        onChange={onChange}
      />
      <p className='text-muted-foreground text-xs'>{TIER_HINT}</p>
    </div>
  );
}

function AuthorName({ uid }: { uid: string }) {
  const info = useUserInfo(uid);
  return <>{getMemberFirstName(info?.displayName, 'Someone')}</>;
}

interface CriterionRowProps {
  criterion: CompareCriterion;
  isOpenable: boolean;
  onOpen: () => void;
}

function CriterionRow({ criterion, isOpenable, onOpen }: CriterionRowProps) {
  const text = (
    <span className='min-w-0 flex-1'>
      <span className='block truncate font-medium'>{criterion.text}</span>
      <span className='text-muted-foreground block truncate text-sm'>
        <AuthorName uid={criterion.createdBy} />
      </span>
    </span>
  );
  if (!isOpenable) {
    return <li className='flex h-14 items-center gap-3'>{text}</li>;
  }
  return (
    <li>
      <Button
        type='button'
        variant='tertiary'
        className='h-14 w-full justify-start gap-3 !px-0 text-left font-normal'
        onClick={onOpen}
      >
        {text}
        <ChevronRight
          className='text-muted-foreground h-5 w-5 shrink-0'
          aria-hidden='true'
        />
      </Button>
    </li>
  );
}

interface StayCriteriaSheetProps {
  isOpen: boolean;
  onClose: () => void;
  trip: TripSpace;
  currentUserId: string;
}

function StayCriteriaSheet({
  isOpen,
  onClose,
  trip,
  currentUserId,
}: StayCriteriaSheetProps) {
  const dispatch = useAppDispatch();
  const { addToast } = useToast();
  const currency = trip.defaultCurrency ?? 'USD';
  const criteria = trip.stayCriteria;
  const freshSuggestions = [
    ...STAY_CRITERION_WORDS.filter(
      (word) =>
        !criteria.some(
          (criterion) => criterion.text.toLowerCase() === word.toLowerCase(),
        ),
    ),
    ...(criteria.some((criterion) => criterion.factKey === 'priceEach')
      ? []
      : [PRICE_SUGGESTION]),
  ];
  const canAdd = canAddStayCriteria(trip, currentUserId);
  const isFull = criteria.length >= MAX_STAY_CRITERIA;
  const [view, setView] = useState<View>({ kind: 'LIST' });
  const [text, setText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [draft, setDraft] = useState(() => emptyDraft(null));
  const [tier, setTier] = useState<CompareTier | null>(null);

  const shownCriterion =
    view.kind === 'CRITERION'
      ? (criteria.find((criterion) => criterion.id === view.id) ?? null)
      : null;
  const shown: View =
    view.kind === 'CRITERION' && shownCriterion === null
      ? { kind: 'LIST' }
      : view;

  const goList = () => {
    setFailure(null);
    setView({ kind: 'LIST' });
  };

  const run = async (write: () => Promise<void>) => {
    setFailure(null);
    setIsBusy(true);
    try {
      await write();
      return true;
    } catch (writeError) {
      setFailure({
        message: getErrorMessage(writeError, "That didn't save. Try again."),
        detail: toDetail(writeError),
      });
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  const addWord = async (chosen: CompareTier) => {
    const added = await run(async () => {
      await dispatch(
        addStayCriterion({
          uid: currentUserId,
          trip,
          fields: {
            text: text.trim(),
            tier: chosen,
            kind: 'YES_NO',
            factKey: null,
            limit: null,
            place: null,
          },
        }),
      ).unwrap();
    });
    if (!added) return;
    setText('');
  };

  const openLimit = (what: LimitWhat | null) => {
    setFailure(null);
    setDraft(emptyDraft(what));
    setTier(null);
    setView({ kind: 'LIMIT' });
  };

  const limit = readLimit(draft, currency);
  const limitReason =
    limit.reason ?? (tier === null ? 'Pick Must or Nice' : null);

  const addLimit = async () => {
    if (limit.fields === null || tier === null) return;
    const fields = limit.fields;
    const added = await run(async () => {
      await dispatch(
        addStayCriterion({
          uid: currentUserId,
          trip,
          fields: { ...fields, tier },
        }),
      ).unwrap();
    });
    if (added) goList();
  };

  const change = (
    criterion: CompareCriterion,
    changes: Partial<StayCriterionFields>,
  ) =>
    run(async () => {
      await dispatch(
        updateStayCriterion({
          uid: currentUserId,
          trip,
          criterionId: criterion.id,
          changes,
        }),
      ).unwrap();
    });

  const remove = async (criterion: CompareCriterion) => {
    setFailure(null);
    try {
      const removed = await dispatch(
        removeStayCriterion({
          uid: currentUserId,
          trip,
          criterionId: criterion.id,
        }),
      ).unwrap();
      setView({ kind: 'LIST' });
      addToast({
        title: 'Removed',
        description: removed.text,
        type: 'info',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () =>
            void dispatch(
              restoreStayCriterion({
                uid: currentUserId,
                trip,
                criterion: removed,
              }),
            )
              .unwrap()
              .catch((undoError) => {
                console.error(
                  'Could not restore a removed criterion',
                  undoError,
                );
                addToast({
                  title: "Couldn't put it back",
                  description: getErrorMessage(undoError, 'Please try again.'),
                  type: 'error',
                });
              }),
        },
      });
    } catch (removeError) {
      setFailure({
        message: getErrorMessage(removeError, "That didn't remove. Try again."),
        detail: toDetail(removeError),
      });
    }
  };

  const submitText = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
  };

  const musts = criteria.filter((criterion) => criterion.tier === 'MUST');
  const nices = criteria.filter((criterion) => criterion.tier === 'NICE');
  const errorLine = failure && (
    <div className='space-y-2'>
      <p className='text-destructive text-sm' role='alert'>
        {failure.message}
      </p>
      <DebugDetails message={failure.detail} />
    </div>
  );

  const renderGroup = (title: string, group: CompareCriterion[]) =>
    group.length > 0 && (
      <section className='space-y-1'>
        <h3 className='text-base leading-[22px] font-semibold'>{title}</h3>
        <ul>
          {group.map((criterion) => {
            const isOpenable = canChangeStayCriterion(
              trip,
              currentUserId,
              criterion,
            );
            return (
              <CriterionRow
                key={criterion.id}
                criterion={criterion}
                isOpenable={isOpenable}
                onOpen={() => {
                  setFailure(null);
                  setDraft(draftFromCriterion(criterion));
                  setView({ kind: 'CRITERION', id: criterion.id });
                }}
              />
            );
          })}
        </ul>
      </section>
    );

  const renderList = () => (
    <div className='space-y-4'>
      {canAdd && !isFull && (
        <div className='space-y-3'>
          <form onSubmit={submitText}>
            <Input
              variant='outline'
              aria-label='Add something that matters'
              placeholder='Add something that matters'
              value={text}
              onChange={(changeEvent) => setText(changeEvent.target.value)}
              maxLength={80}
            />
          </form>
          {text.trim() === '' ? (
            freshSuggestions.length > 0 && (
              <SuggestionChips
                label='Try one'
                suggestions={freshSuggestions}
                onPick={(word) => {
                  if (word === PRICE_SUGGESTION) return openLimit('priceEach');
                  setText(word);
                }}
              />
            )
          ) : (
            <div className='space-y-2'>
              <Button
                type='button'
                variant='secondary'
                className='w-full'
                disabled={isBusy}
                onClick={() => void addWord('MUST')}
              >
                Add as a must
              </Button>
              <Button
                type='button'
                variant='tertiary'
                className='w-full'
                disabled={isBusy}
                onClick={() => void addWord('NICE')}
              >
                Add as a nice-to-have
              </Button>
            </div>
          )}
          {text.trim() === '' && (
            <Button
              type='button'
              variant='tertiary'
              className='h-12 w-full justify-start gap-3 !px-0 text-left font-normal'
              onClick={() => openLimit(null)}
            >
              <SlidersHorizontal
                className='text-muted-foreground h-4 w-4 shrink-0'
                aria-hidden='true'
              />
              <span className='min-w-0 flex-1 text-sm'>
                Add a limit: price, beds, time to a place
              </span>
              <ChevronRight
                className='text-muted-foreground h-4 w-4 shrink-0'
                aria-hidden='true'
              />
            </Button>
          )}
        </div>
      )}
      {canAdd && isFull && (
        <p className='text-muted-foreground text-sm'>{MAX_CRITERIA_LINE}</p>
      )}
      {!canAdd && (
        <p className='text-muted-foreground text-sm'>
          Viewers can see what matters but not add to it.
        </p>
      )}
      {errorLine}
      {renderGroup('Must', musts)}
      {renderGroup('Nice', nices)}
    </div>
  );

  const renderLimit = () => (
    <div className='space-y-4'>
      <BackLink onBack={goList} label='What matters' />
      <div className='space-y-2'>
        <p className='text-sm font-medium'>What to limit</p>
        <PillGroup
          label='What to limit'
          options={LIMIT_OPTIONS}
          value={draft.what}
          onChange={(what) => setDraft({ ...draft, what })}
        />
      </div>
      <LimitFields
        draft={draft}
        trip={trip}
        onChange={(next) => setDraft({ ...draft, ...next })}
      />
      <TierField value={tier} onChange={setTier} />
      {errorLine}
      <ModalFooterActions
        note={limitReason}
        rightActions={
          <Button
            type='button'
            loading={isBusy}
            disabled={isBusy || limitReason !== null}
            onClick={() => void addLimit()}
          >
            Add
          </Button>
        }
      />
    </div>
  );

  const renderCriterion = (criterion: CompareCriterion) => (
    <CriterionView
      key={criterion.id}
      criterion={criterion}
      trip={trip}
      draft={draft}
      onDraft={(next) => setDraft({ ...draft, ...next })}
      currency={currency}
      isBusy={isBusy}
      errorLine={errorLine}
      onBack={goList}
      onChange={(changes) => change(criterion, changes)}
      onRemove={() => void remove(criterion)}
    />
  );

  return (
    <FormSheet
      isOpen={isOpen}
      onClose={onClose}
      title='What matters to us'
      viewKey={
        shown.kind === 'CRITERION'
          ? `criterion-${shown.id}`
          : shown.kind.toLowerCase()
      }
    >
      <div className='space-y-4'>
        {shown.kind === 'LIST' && (
          <p className='text-muted-foreground text-sm'>
            {canAdd
              ? 'Stays that meet every must come first, then ones with a must not known yet, then ones that miss one.'
              : 'You can answer Yes or No for a stay on its sheet.'}
          </p>
        )}
        {shown.kind === 'LIST' && renderList()}
        {shown.kind === 'LIMIT' && renderLimit()}
        {shown.kind === 'CRITERION' &&
          shownCriterion !== null &&
          renderCriterion(shownCriterion)}
      </div>
    </FormSheet>
  );
}

interface CriterionViewProps {
  criterion: CompareCriterion;
  trip: TripSpace;
  draft: LimitDraft;
  onDraft: (next: Partial<LimitDraft>) => void;
  currency: string;
  isBusy: boolean;
  errorLine: ReactNode;
  onBack: () => void;
  onChange: (changes: Partial<StayCriterionFields>) => Promise<boolean>;
  onRemove: () => void;
}

function CriterionView({
  criterion,
  trip,
  draft,
  onDraft,
  currency,
  isBusy,
  errorLine,
  onBack,
  onChange,
  onRemove,
}: CriterionViewProps) {
  const [wording, setWording] = useState(criterion.text);
  const isLimit = criterion.kind !== 'YES_NO';
  const reading = readLimit(draft, currency);
  const isLimitChanged =
    reading.fields !== null &&
    (reading.fields.limit !== criterion.limit ||
      reading.fields.place?.placeId !== criterion.place?.placeId ||
      reading.fields.place?.label !== criterion.place?.label);

  const saveWording = () => {
    const next = wording.trim();
    if (next === '' || next === criterion.text) {
      setWording(criterion.text);
      return;
    }
    void onChange({ text: next });
  };

  return (
    <div className='space-y-4'>
      <BackLink onBack={onBack} label='What matters' />
      <TierField
        value={criterion.tier}
        onChange={(tier) => {
          if (tier !== criterion.tier) void onChange({ tier });
        }}
      />
      {isLimit ? (
        <div className='space-y-3'>
          <p className='font-medium'>{criterion.text}</p>
          <LimitFields draft={draft} trip={trip} onChange={onDraft} />
        </div>
      ) : (
        <form
          onSubmit={(submitEvent) => {
            submitEvent.preventDefault();
            saveWording();
          }}
        >
          <Input
            variant='outline'
            aria-label='What matters'
            value={wording}
            maxLength={80}
            onChange={(changeEvent) => setWording(changeEvent.target.value)}
            onBlur={saveWording}
          />
        </form>
      )}
      {errorLine}
      <ModalFooterActions
        leftActions={<DeleteIconButton label='Remove' onClick={onRemove} />}
        rightActions={
          isLimit ? (
            <Button
              type='button'
              loading={isBusy}
              disabled={isBusy || !isLimitChanged}
              onClick={() => {
                if (reading.fields === null) return;
                void onChange(reading.fields);
              }}
            >
              Save
            </Button>
          ) : undefined
        }
        note={isLimit ? reading.reason : null}
      />
    </div>
  );
}

export default StayCriteriaSheet;
