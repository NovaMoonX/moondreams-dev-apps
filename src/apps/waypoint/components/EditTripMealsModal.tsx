import { useState } from 'react';

import { Button, Modal } from '@moondreamsdev/dreamer-ui/components';
import { useToast } from '@moondreamsdev/dreamer-ui/hooks';

import { useSheetHistory } from '@/hooks/useBackHistory';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import AppToggle from '@/components/AppToggle';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { MultiPillGroup } from '@/components/PillGroup';
import { getErrorMessage } from '@/utils/errorUtils';
import { MEAL_TYPE_LABELS, WATCHABLE_MEALS } from '@apps/waypoint/constants';
import type { MealType, TripSpace } from '@apps/waypoint/types';
import { getWatchedMeals } from '@apps/waypoint/utils/missingMeals';
import { useWaypointOwnEmoji } from '@apps/waypoint/hooks/useWaypointOwnEmoji';
import { getPillMark, toMark } from '@apps/waypoint/marks';
import WaypointMark from '@apps/waypoint/components/WaypointMark';

interface EditTripMealsModalProps {
  isOpen: boolean;
  trip: TripSpace;
  isSubmitting?: boolean;
  onSubmit: (watchedMeals: MealType[]) => Promise<void> | void;
  onClose: () => void;
  /** Draws one switch per meal that saves the moment it flips, instead of a staged form. */
  onSaveNow?: (watchedMeals: MealType[]) => Promise<unknown>;
}

const getMealOptions = (hasEmoji: boolean) =>
  WATCHABLE_MEALS.map((meal) => ({
    value: meal,
    label: MEAL_TYPE_LABELS[meal],
    ...getPillMark(toMark('meal', meal), hasEmoji),
  }));

const sortMeals = (meals: readonly MealType[]): MealType[] =>
  WATCHABLE_MEALS.filter((meal) => meals.includes(meal));

interface MealSwitchesSheetProps {
  isOpen: boolean;
  trip: TripSpace;
  onSaveNow: (watchedMeals: MealType[]) => Promise<unknown>;
  onClose: () => void;
}

function MealSwitchesSheet({
  isOpen,
  trip,
  onSaveNow,
  onClose,
}: MealSwitchesSheetProps) {
  const { addToast } = useToast();
  const [meals, setMeals] = useState<MealType[]>(
    sortMeals(getWatchedMeals(trip)),
  );
  const [savingMeals, setSavingMeals] = useState<MealType[]>([]);

  const handleFlip = async (meal: MealType, isOn: boolean) => {
    const next = sortMeals(
      isOn ? [...meals, meal] : meals.filter((item) => item !== meal),
    );
    setMeals(next);
    setSavingMeals((current) => [...current, meal]);
    try {
      await onSaveNow(next);
    } catch (saveError) {
      setMeals((current) =>
        sortMeals(
          isOn ? current.filter((item) => item !== meal) : [...current, meal],
        ),
      );
      addToast({
        title: "Couldn't save that",
        description: getErrorMessage(saveError, 'Please try again.'),
        type: 'error',
      });
    } finally {
      setSavingMeals((current) => current.filter((item) => item !== meal));
    }
  };

  return (
    <FormSheet isOpen={isOpen} onClose={onClose} title='Meals to watch'>
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm text-pretty'>
          {meals.length > 0
            ? 'Upcoming days on the Timeline with none of these planned get a quiet note, with a shortcut to add one.'
            : 'The Timeline stays quiet about days with no meal planned.'}
        </p>
        <ul className='divide-border divide-y'>
          {WATCHABLE_MEALS.map((meal) => (
            <li key={meal}>
              <label className='flex min-h-16 items-center gap-3'>
                <span className='bg-accent text-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-full'>
                  <WaypointMark
                    mark={toMark('meal', meal)}
                    className='size-5'
                  />
                </span>
                <span className='min-w-0 flex-1 font-medium'>
                  {MEAL_TYPE_LABELS[meal]}
                </span>
                <AppToggle
                  checked={meals.includes(meal)}
                  disabled={savingMeals.includes(meal)}
                  onCheckedChange={(checked) => void handleFlip(meal, checked)}
                  aria-label={`Watch for ${MEAL_TYPE_LABELS[meal].toLowerCase()}`}
                />
              </label>
            </li>
          ))}
        </ul>
        <ModalFooterActions
          rightActions={
            <Button type='button' onClick={onClose}>
              Done
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

function EditTripMealsModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
  onSaveNow,
}: EditTripMealsModalProps) {
  if (onSaveNow) {
    return (
      <MealSwitchesSheet
        isOpen={isOpen}
        trip={trip}
        onSaveNow={onSaveNow}
        onClose={onClose}
      />
    );
  }
  return (
    <MealPillsModal
      isOpen={isOpen}
      trip={trip}
      isSubmitting={isSubmitting}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}

function MealPillsModal({
  isOpen,
  trip,
  isSubmitting = false,
  onSubmit,
  onClose,
}: Omit<EditTripMealsModalProps, 'onSaveNow'>) {
  const hasEmoji = useWaypointOwnEmoji();
  const saved = getWatchedMeals(trip);
  const [openedMeals] = useState(() => sortMeals(saved));
  const [isOn, setIsOn] = useState(openedMeals.length > 0);
  const [meals, setMeals] = useState<MealType[]>(openedMeals);
  const [error, setError] = useState<string | null>(null);
  const next = isOn ? meals : [];
  const hasChanged = next.join() !== sortMeals(saved).join();
  const requestClose = useDiscardGuard({
    isDirty: next.join() !== openedMeals.join(),
    onClose,
    isBusy: isSubmitting,
    title: 'Discard your changes?',
  });
  const { dialogId, onDialogClose } = useSheetHistory(isOpen, requestClose);

  const handleSubmit = async () => {
    setError(null);
    try {
      await onSubmit(next);
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to save the meals.'));
    }
  };

  return (
    <Modal
      id={dialogId}
      isOpen={isOpen}
      onClose={onDialogClose}
      title='Meals to plan'
    >
      <div className='space-y-4'>
        <div className='flex items-center justify-between gap-3'>
          <span className='text-sm'>Point out days missing a meal</span>
          <AppToggle
            checked={isOn}
            onCheckedChange={(checked) => {
              setIsOn(checked);
              if (checked && meals.length === 0) setMeals(['LUNCH', 'DINNER']);
            }}
            aria-label='Point out days missing a meal'
          />
        </div>
        {isOn && (
          <MultiPillGroup
            label='Which meals?'
            options={getMealOptions(hasEmoji)}
            values={meals}
            onChange={(picked) => setMeals(sortMeals(picked))}
            showAll
          />
        )}
        <p className='text-muted-foreground text-sm'>
          {isOn
            ? 'Upcoming days on the Timeline with none of these planned get a quiet note, with a shortcut to add one.'
            : 'The Timeline stays quiet about days with no meal planned.'}
        </p>
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button type='button' variant='secondary' onClick={requestClose}>
              Cancel
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={
                isSubmitting || !hasChanged || (isOn && meals.length === 0)
              }
              onClick={() => void handleSubmit()}
            >
              {isSubmitting ? 'Saving…' : 'Save'}
            </Button>
          }
        />
      </div>
    </Modal>
  );
}

export default EditTripMealsModal;
