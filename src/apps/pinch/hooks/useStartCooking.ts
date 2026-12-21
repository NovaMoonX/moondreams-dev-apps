import { useStore } from 'react-redux';

import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import type { RootState } from '@/store';
import { MAX_COOK_DISHES } from '@apps/pinch/constants';
import { usePinchOverlay } from '@apps/pinch/hooks/usePinchOverlay';
import {
  clearCookingSession,
  readCookingSession,
} from '@apps/pinch/lib/cookingSessionStorage';
import { cancelTimerPush } from '@apps/pinch/lib/timerPush';
import {
  selectPlannedMeals,
  selectRecipesById,
} from '@apps/pinch/store/selectors';
import type { PlateCookRecipe } from '@apps/pinch/types';
import {
  getTimerReminderIds,
  resolveCookingResume,
} from '@apps/pinch/utils/cookSession';
import { addCookDishes } from '@apps/pinch/utils/cooks';
import { getMonthWindow } from '@apps/pinch/utils/dayKeys';
import { getPlateTitle } from '@apps/pinch/utils/mealFormat';

interface CookStart {
  recipeId: string;
  servings?: number;
  plannedMealId?: string;
  plate?: PlateCookRecipe[];
}

/** Starts cooking, and when a session is saved asks whether the new dish joins it, so a second cook is never a second tab. `beforeOpen` runs just before the screen opens (a drawer closing). */
export function useStartCooking(uid: string) {
  const { openSubview } = usePinchOverlay();
  const { confirm } = useActionModal();
  const store = useStore<RootState>();

  return async (start: CookStart, beforeOpen?: () => void) => {
    const open = (subview: Parameters<typeof openSubview>[0]) => {
      beforeOpen?.();
      openSubview(subview);
    };
    const fresh = { kind: 'cook' as const, ...start };
    const state = store.getState();
    const recipesById = selectRecipesById(state);
    const snapshot = readCookingSession(uid, Date.now());
    const windowKey = state.pinch.plannedMeals.windowKey;
    const plan =
      snapshot === null
        ? null
        : resolveCookingResume(snapshot, recipesById, {
            ids: new Set(selectPlannedMeals(state).map((meal) => meal.id)),
            window: windowKey === null ? null : getMonthWindow(windowKey),
          });
    if (snapshot === null || plan === null) {
      open(fresh);
      return;
    }

    const toDish = (entry: { recipeId: string; servings: number }) => ({
      recipeId: entry.recipeId,
      servings: entry.servings,
      plannedMealId: start.plannedMealId ?? null,
    });
    const incoming = (
      start.plate ?? [
        {
          recipeId: start.recipeId,
          servings:
            start.servings ?? recipesById.get(start.recipeId)?.servings ?? 1,
        },
      ]
    ).map(toDish);
    const saved: PlateCookRecipe[] = plan.open.plate ?? [
      {
        recipeId: plan.open.recipeId,
        servings:
          plan.open.servings ??
          recipesById.get(plan.open.recipeId)?.servings ??
          1,
        plannedMealId: plan.open.plannedMealId,
      },
    ];
    const openSaved = (
      dishes: PlateCookRecipe[],
      currentId: string,
      addedIds?: string[],
    ) =>
      open({
        kind: 'cook',
        recipeId: plan.open.recipeId,
        plannedMealId: plan.open.plannedMealId ?? undefined,
        plate: dishes,
        resume: { ...plan.resume, currentId },
        ...(addedIds === undefined ? {} : { addedIds }),
      });
    const startOver = () => {
      getTimerReminderIds(snapshot.resume.timers).forEach(cancelTimerPush);
      clearCookingSession(uid);
      open(fresh);
    };

    const merged = addCookDishes(saved, incoming, MAX_COOK_DISHES);
    if (
      incoming.every((dish) => saved.some((s) => s.recipeId === dish.recipeId))
    ) {
      openSaved(saved, incoming[0].recipeId);
      return;
    }
    const names = incoming.map(
      (dish) => recipesById.get(dish.recipeId)?.title ?? 'this',
    );
    const newTitle = getPlateTitle(names).title;
    if (merged.added.length === 0) {
      const isStartingOver = await confirm({
        title: 'Six dishes already',
        message: `You're cooking ${plan.title}. Six dishes is the most at once. Start over with ${newTitle} instead?`,
        confirmText: 'Start over',
        cancelText: 'Not now',
        destructive: true,
      });
      if (isStartingOver) startOver();
      return;
    }
    const isStartingOver = await confirm({
      title: 'Add to what you’re cooking?',
      message: `You're cooking ${plan.title}. Add ${newTitle} to it?`,
      confirmText: 'Start over',
      cancelText: 'Add to it',
      destructive: true,
    });
    if (isStartingOver) {
      startOver();
      return;
    }
    openSaved(
      merged.dishes,
      merged.added[0].recipeId,
      merged.added.map((dish) => dish.recipeId),
    );
  };
}
