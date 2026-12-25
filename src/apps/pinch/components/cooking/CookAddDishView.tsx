import { useMemo, useState, type ReactNode } from 'react';

import { Button } from '@moondreamsdev/dreamer-ui/components';

import ActionGroup from '@/components/ActionGroup';
import BackLink from '@/components/BackLink';
import SearchInput from '@/components/SearchInput';
import { useAppSelector } from '@/store';
import CoverImage from '@apps/pinch/components/shared/CoverImage';
import { MEAL_TYPE_LABELS } from '@apps/pinch/constants';
import {
  selectCooksById,
  selectCookSummaries,
  selectIngredientsById,
  selectPlannedMeals,
  selectRecipes,
  selectRecipesById,
} from '@apps/pinch/store/selectors';
import type { Recipe } from '@apps/pinch/types';
import { searchByName } from '@apps/pinch/utils/catalogSearch';
import { getPlanDishChoices, getPlannedCookId } from '@apps/pinch/utils/cooks';
import { getLocalTodayDate } from '@apps/pinch/utils/dayKeys';
import { getPlannedMealTitle } from '@apps/pinch/utils/mealFormat';
import {
  formatMinutes,
  formatServings,
  getTotalMinutes,
} from '@apps/pinch/utils/recipeFormat';

const MAX_RECENT_DISHES = 12;

export interface NewCookDish {
  recipeId: string;
  plannedServings: number | null;
  plannedMealId: string | null;
}

interface CookAddDishViewProps {
  /** The recipes the session already holds. */
  dishIds: string[];
  /** The words a spoken request named, so the search starts on them. */
  initialQuery: string;
  onBack: () => void;
  onAdd: (dishes: NewCookDish[]) => void;
  /** A dish already in the session is shown instead of added twice. */
  onShow: (recipeId: string) => void;
}

interface DishRowProps {
  lead: ReactNode;
  title: string;
  facts: string[];
  end: ReactNode;
  label: string;
  onPick: (() => void) | null;
}

function DishRow({ lead, title, facts, end, label, onPick }: DishRowProps) {
  const body = (
    <>
      {lead}
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-base font-medium'>{title}</span>
        <span className='text-muted-foreground block truncate text-xs font-normal'>
          {facts.join(' · ')}
        </span>
      </span>
      {end}
    </>
  );
  if (onPick === null) {
    return (
      <div className='text-muted-foreground flex min-h-16 w-full items-center gap-3 px-3 py-2'>
        {body}
      </div>
    );
  }
  return (
    <Button
      type='button'
      variant='tertiary'
      size='stripped'
      rounded='none'
      aria-label={label}
      onClick={onPick}
      className='text-foreground! hover:bg-muted flex min-h-16 w-full items-center justify-start gap-3 px-3 py-2 text-left font-normal whitespace-normal focus-visible:rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2'
    >
      {body}
    </Button>
  );
}

const AddMark = () => (
  <span className='text-primary shrink-0 text-sm font-medium'>Add</span>
);

const Note = ({ children }: { children: string }) => (
  <span className='text-muted-foreground shrink-0 text-xs'>{children}</span>
);

function CookAddDishView({
  dishIds,
  initialQuery,
  onBack,
  onAdd,
  onShow,
}: CookAddDishViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const recipesById = useAppSelector(selectRecipesById);
  const recipes = useAppSelector(selectRecipes);
  const plannedMeals = useAppSelector(selectPlannedMeals);
  const ingredientsById = useAppSelector(selectIngredientsById);
  const cooksById = useAppSelector(selectCooksById);
  const cookSummaries = useAppSelector(selectCookSummaries);
  const here = useMemo(() => new Set(dishIds), [dishIds]);
  const trimmed = query.trim();

  const getFacts = (recipe: Recipe) => {
    const total = getTotalMinutes(recipe);
    return [
      formatServings(recipe.servings),
      total === null ? null : formatMinutes(total),
    ].filter((fact) => fact !== null);
  };
  const getLead = (recipe: Recipe) => (
    <CoverImage
      coverPath={recipe.coverPath ?? null}
      coverUrl={recipe.coverUrl ?? null}
      version={recipe.updatedAt}
      size={48}
    />
  );
  const getRecipeRow = (
    recipe: Recipe,
    dish: NewCookDish,
    extraFacts: string[] = [],
  ) => {
    const facts = [...extraFacts, ...getFacts(recipe)];
    if (here.has(recipe.id)) {
      return (
        <DishRow
          key={`${dish.plannedMealId ?? 'own'}:${recipe.id}`}
          lead={getLead(recipe)}
          title={recipe.title}
          facts={facts}
          end={<Note>Cooking now</Note>}
          label={`${recipe.title}, cooking now. Show it`}
          onPick={() => onShow(recipe.id)}
        />
      );
    }
    if (recipe.steps.length === 0) {
      return (
        <DishRow
          key={`${dish.plannedMealId ?? 'own'}:${recipe.id}`}
          lead={getLead(recipe)}
          title={recipe.title}
          facts={facts}
          end={<Note>No steps to cook</Note>}
          label={recipe.title}
          onPick={null}
        />
      );
    }
    return (
      <DishRow
        key={`${dish.plannedMealId ?? 'own'}:${recipe.id}`}
        lead={getLead(recipe)}
        title={recipe.title}
        facts={facts}
        end={<AddMark />}
        label={`Add ${recipe.title}`}
        onPick={() => onAdd([dish])}
      />
    );
  };
  const own = (recipe: Recipe): NewCookDish => ({
    recipeId: recipe.id,
    plannedServings: null,
    plannedMealId: null,
  });

  const today = getLocalTodayDate();
  const planChoices = getPlanDishChoices(
    plannedMeals.filter((meal) => meal.date === today),
    recipesById,
    (plannedMealId, recipeId) =>
      cooksById.has(getPlannedCookId(plannedMealId, recipeId) ?? ''),
  );
  const planRows = planChoices.flatMap(({ meal, dishes }) => {
    const missing = dishes.filter((dish) => !here.has(dish.recipeId));
    const mealLabel = MEAL_TYPE_LABELS[meal.mealType];
    const rows = dishes.flatMap((dish) => {
      const recipe = recipesById.get(dish.recipeId);
      return recipe
        ? [
            getRecipeRow(
              recipe,
              {
                recipeId: dish.recipeId,
                plannedServings: dish.servings,
                plannedMealId: meal.id,
              },
              [mealLabel],
            ),
          ]
        : [];
    });
    const mealTitle = getPlannedMealTitle(meal, recipesById, ingredientsById);
    if (missing.length === 0) {
      return [
        <DishRow
          key={`meal:${meal.id}`}
          lead={
            <span
              className='bg-accent text-accent-foreground flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl'
              aria-hidden='true'
            >
              🍽️
            </span>
          }
          title={mealTitle}
          facts={[mealLabel]}
          end={<Note>Already cooking</Note>}
          label={`${mealTitle}, already cooking. Show it`}
          onPick={() => onShow(dishes[0].recipeId)}
        />,
      ];
    }
    return [
      ...(missing.length < 2
        ? []
        : [
            <DishRow
              key={`all:${meal.id}`}
              lead={
                <span
                  className='bg-accent text-accent-foreground flex size-12 shrink-0 items-center justify-center rounded-xl text-2xl'
                  aria-hidden='true'
                >
                  🍽️
                </span>
              }
              title={`Add all ${missing.length}`}
              facts={[mealTitle, mealLabel]}
              end={<AddMark />}
              label={`Add all ${missing.length} dishes of ${mealTitle}`}
              onPick={() =>
                onAdd(
                  missing.map((dish) => ({
                    recipeId: dish.recipeId,
                    plannedServings: dish.servings,
                    plannedMealId: meal.id,
                  })),
                )
              }
            />,
          ]),
      ...rows,
    ];
  });

  const planIds = new Set(
    planChoices.flatMap(({ dishes }) => dishes.map((dish) => dish.recipeId)),
  );
  const recents = recipes
    .filter(
      (recipe) =>
        recipe.steps.length > 0 &&
        !here.has(recipe.id) &&
        !planIds.has(recipe.id),
    )
    .map((recipe) => ({
      recipe,
      at: Math.max(
        cookSummaries.get(recipe.id)?.lastCookedAt ?? 0,
        recipe.updatedAt,
      ),
    }))
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_RECENT_DISHES)
    .map(({ recipe }) => recipe);

  const skippedCount = recipes.filter(
    (recipe) =>
      recipe.steps.length === 0 &&
      !here.has(recipe.id) &&
      !planIds.has(recipe.id),
  ).length;

  const found = searchByName(
    recipes.map((recipe) => ({ name: recipe.title, recipe })),
    trimmed,
  ).map((match) => match.recipe);

  const getBody = () => {
    if (trimmed !== '') {
      if (found.length === 0) {
        return (
          <p className='bg-accent/60 border-border rounded-2xl border p-4 text-sm'>
            No recipe called “{trimmed}”
          </p>
        );
      }
      return (
        <ActionGroup isRoomy>
          {found.map((recipe) => getRecipeRow(recipe, own(recipe)))}
        </ActionGroup>
      );
    }
    if (planRows.length === 0 && recents.length === 0) {
      return (
        <p className='text-muted-foreground py-2 text-center text-sm'>
          Search your recipes to cook one alongside.
        </p>
      );
    }
    return (
      <>
        <ActionGroup isRoomy caption='On today’s plan'>
          {planRows}
        </ActionGroup>
        <ActionGroup isRoomy caption='Your recipes'>
          {recents.map((recipe) => getRecipeRow(recipe, own(recipe)))}
        </ActionGroup>
        {skippedCount > 0 && (
          <p className='text-muted-foreground text-center text-xs'>
            {skippedCount === 1
              ? "1 recipe without steps isn't shown."
              : `${skippedCount} recipes without steps aren't shown.`}
          </p>
        )}
      </>
    );
  };

  return (
    <div className='space-y-4'>
      <BackLink onBack={onBack} label='Back to cooking' />
      <SearchInput
        value={query}
        onChange={setQuery}
        placeholder='Search your recipes'
      />
      {getBody()}
    </div>
  );
}

export default CookAddDishView;
