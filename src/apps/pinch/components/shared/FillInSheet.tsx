import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { Button, Input, Label } from '@moondreamsdev/dreamer-ui/components';

import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import MoneyInput from '@/components/MoneyInput';
import { useAppDispatch, useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import { parseMoneyToCents } from '@/utils/moneyUtils';
import StorePicker from '@apps/pinch/components/kitchen/StorePicker';
import UsdaFoodPicker from '@apps/pinch/components/shared/UsdaFoodPicker';
import UnitSelect from '@apps/pinch/components/shared/UnitSelect';
import {
  MAX_PRICE_CENTS,
  MAX_SERVING_AMOUNT,
  NUTRITION_CELLS,
} from '@apps/pinch/constants';
import {
  foodMatchesQueryOptions,
  type FoodMatch,
} from '@apps/pinch/queries/foodNutritionQueries';
import { saveIngredient } from '@apps/pinch/store/actions/ingredientActions';
import { saveProduct } from '@apps/pinch/store/actions/productActions';
import {
  selectDefaultProducts,
  selectIngredientsById,
  selectPlannedMeals,
  selectRecipes,
  selectRecipesById,
  selectShowNutrition,
  selectStoresById,
} from '@apps/pinch/store/selectors';
import type { Gap, Product, ResolvedIngredient, Unit } from '@apps/pinch/types';
import { getGapKey } from '@apps/pinch/utils/gaps';
import {
  getIngredientUses,
  getPackageUnit,
  getUseText,
  rankGaps,
} from '@apps/pinch/utils/gapOrder';
import { formatSize } from '@apps/pinch/utils/productFormat';

interface RowState {
  storeId: string | null;
  price: string;
  sizeAmount: string;
  sizeUnit: Unit;
}

interface FillInSheetProps {
  uid: string;
  gaps: Gap[];
  onClose: () => void;
}

const MAX_LOOKUP_NAMES = 30;

/** A custom ingredient with no numbers at all and no source is the one USDA's table may fill in whole. */
const canPrefill = (ingredient: ResolvedIngredient | undefined) =>
  ingredient !== undefined &&
  ingredient.isCustom &&
  Object.values(ingredient.per100g).every((value) => value === null);

const isBlank = (row: RowState) =>
  row.price.trim() === '' && row.sizeAmount.trim() === '';

function FillInSheet({ uid, gaps, onClose }: FillInSheetProps) {
  const dispatch = useAppDispatch();
  const ingredientsById = useAppSelector(selectIngredientsById);
  const defaultProducts = useAppSelector(selectDefaultProducts);
  const storesById = useAppSelector(selectStoresById);
  const recipes = useAppSelector(selectRecipes);
  const recipesById = useAppSelector(selectRecipesById);
  const plannedMeals = useAppSelector(selectPlannedMeals);
  const uses = getIngredientUses(
    recipes,
    plannedMeals,
    recipesById,
    ingredientsById,
  );
  const [rows] = useState(() => rankGaps(gaps, uses));
  const [lastStoreId, setLastStoreId] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, RowState>>({});
  const [nutrition, setNutrition] = useState<
    Record<string, Record<string, string>>
  >({});
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<'form' | 'pick'>('form');
  const [choices, setChoices] = useState<Record<string, FoodMatch | 'NONE'>>(
    {},
  );
  const [lookupNames] = useState(() =>
    rows
      .filter(
        (gap) =>
          gap.kind === 'NO_NUTRITION' &&
          canPrefill(ingredientsById.get(gap.ingredientId)),
      )
      .slice(0, MAX_LOOKUP_NAMES)
      .map((gap) => ingredientsById.get(gap.ingredientId)?.name ?? ''),
  );
  const { data: foundMatches } = useQuery({
    ...foodMatchesQueryOptions(lookupNames),
    enabled: lookupNames.length > 0,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const getRow = (gap: Gap): RowState =>
    values[getGapKey(gap)] ?? {
      storeId:
        lastStoreId !== null && storesById.has(lastStoreId)
          ? lastStoreId
          : null,
      price: '',
      sizeAmount: '',
      sizeUnit: getPackageUnit(
        uses.get(gap.ingredientId),
        ingredientsById.get(gap.ingredientId),
      ),
    };
  const update = (id: string, gap: Gap, patch: Partial<RowState>) =>
    setValues((current) => ({
      ...current,
      [id]: { ...getRow(gap), ...current[id], ...patch },
    }));

  const getDraft = (gap: Gap, row: RowState) => {
    const sizeAmount =
      row.sizeAmount.trim() === '' ? null : Number(row.sizeAmount);
    const hasSize =
      sizeAmount !== null &&
      Number.isFinite(sizeAmount) &&
      sizeAmount > 0 &&
      sizeAmount <= MAX_SERVING_AMOUNT;
    if (!hasSize) return null;
    if (gap.kind === 'NOT_COMPARABLE') {
      const product = defaultProducts.get(gap.ingredientId);
      return product
        ? {
            id: product.id,
            ingredientId: gap.ingredientId,
            storeId: product.storeId,
            label: product.label,
            priceCents: product.priceCents,
            sizeAmount,
            sizeUnit: row.sizeUnit,
            url: product.url,
            makeDefault: true,
          }
        : null;
    }
    const priceCents = parseMoneyToCents(row.price);
    if (
      priceCents === null ||
      priceCents > MAX_PRICE_CENTS ||
      row.storeId === null ||
      !storesById.has(row.storeId)
    )
      return null;
    return {
      id: null,
      ingredientId: gap.ingredientId,
      storeId: row.storeId,
      label: null,
      priceCents,
      sizeAmount,
      sizeUnit: row.sizeUnit,
      url: null,
      makeDefault: true,
    };
  };

  const show = useAppSelector(selectShowNutrition);
  const gap = rows[index];
  const ingredient = ingredientsById.get(gap.ingredientId);
  const row = getRow(gap);
  const product: Product | undefined = defaultProducts.get(gap.ingredientId);
  const name = ingredient?.name ?? 'Removed ingredient';
  const useText = getUseText(uses.get(gap.ingredientId), ingredient);
  const isNutrition = gap.kind === 'NO_NUTRITION';
  const metricsAsked = NUTRITION_CELLS.filter(
    (cell) => show[cell.key] && ingredient?.per100g[cell.key] === null,
  );
  const typed = nutrition[getGapKey(gap)] ?? {};
  const typedValues = metricsAsked.map((cell) => ({
    key: cell.key,
    text: (typed[cell.key] ?? '').trim(),
  }));
  const isNutritionValid =
    typedValues.some((entry) => entry.text !== '') &&
    typedValues.every(
      (entry) =>
        entry.text === '' ||
        (Number.isFinite(Number(entry.text)) &&
          Number(entry.text) >= 0 &&
          Number(entry.text) <= 100000),
    );
  const gapKey = getGapKey(gap);
  const getMatch = (): FoodMatch | null => {
    const chosen = choices[gapKey];
    if (chosen === 'NONE') return null;
    if (chosen !== undefined) return chosen;
    const found = foundMatches?.[lookupNames.indexOf(name)] ?? null;
    return isNutrition &&
      canPrefill(ingredient) &&
      typedValues.every((entry) => entry.text === '')
      ? found
      : null;
  };
  const match = getMatch();
  const getShownText = (key: (typeof NUTRITION_CELLS)[number]['key']) => {
    if (match === null) return typed[key] ?? '';
    const value = match.per100g[key];
    return value === null ? '' : String(Math.round(value * 10) / 10);
  };
  const draft = isNutrition ? null : getDraft(gap, row);
  const canSave = isNutrition
    ? match !== null || isNutritionValid
    : draft !== null;
  const isLast = index + 1 >= rows.length;

  const advance = () => {
    setError(null);
    if (isLast) {
      onClose();
      return;
    }
    setIndex(index + 1);
  };

  const handleSave = async () => {
    if (!canSave || !ingredient) {
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      if (isNutrition) {
        await dispatch(
          saveIngredient({
            uid,
            draft: {
              id: ingredient.id,
              catalogId: ingredient.isCustom ? null : ingredient.id,
              name: ingredient.name,
              familyId: ingredient.familyId,
              newFamilyName: null,
              nutrition:
                match !== null
                  ? match.per100g
                  : {
                      ...ingredient.per100g,
                      ...Object.fromEntries(
                        typedValues
                          .filter((entry) => entry.text !== '')
                          .map((entry) => [entry.key, Number(entry.text)]),
                      ),
                    },
              nutritionSource:
                match !== null
                  ? {
                      kind: 'usda',
                      fdcId: match.fdcId,
                      description: match.description,
                    }
                  : null,
              bridges:
                match !== null
                  ? { gramsEach: match.gramsEach, gramsPerMl: match.gramsPerMl }
                  : null,
              servingAmount: ingredient.serving.amount,
              servingUnit: ingredient.serving.unit,
            },
          }),
        ).unwrap();
      } else if (draft) {
        await dispatch(saveProduct({ uid, draft })).unwrap();
      }
      setIsSubmitting(false);
      advance();
    } catch (submitError) {
      setError(getErrorMessage(submitError, 'Unable to save these details.'));
      setIsSubmitting(false);
    }
  };

  return (
    <FormSheet
      isOpen
      onClose={onClose}
      title={isNutrition ? 'Nutrition values' : 'Prices and sizes'}
      viewKey={view}
    >
      {view === 'pick' && (
        <UsdaFoodPicker
          name={name}
          onBack={() => setView('form')}
          onPick={(picked) => {
            setChoices((current) => ({ ...current, [gapKey]: picked }));
            setView('form');
          }}
          onOwn={() => {
            setChoices((current) => ({ ...current, [gapKey]: 'NONE' }));
            setNutrition((current) => ({ ...current, [gapKey]: {} }));
            setView('form');
          }}
        />
      )}
      <div className={view === 'pick' ? 'hidden' : 'grid gap-4'}>
        <div>
          <div className='flex items-center gap-3'>
            <p className='min-w-0 flex-1 truncate text-lg font-medium'>
              {name}
            </p>
            {rows.length > 1 && (
              <span className='text-muted-foreground text-sm whitespace-nowrap'>
                {index + 1} of {rows.length}
              </span>
            )}
          </div>
          {useText && (
            <p className='text-muted-foreground text-sm wrap-break-word'>
              {useText}
            </p>
          )}
        </div>
        {isNutrition && (
          <div className='space-y-3'>
            <p className='text-muted-foreground text-sm'>
              {metricsAsked.length === 0
                ? `${name} has its values, but Pinch can't turn the amount in your recipe into grams. A unit with a weight, like g, oz or lb, will fix it.`
                : `What's in 100 g of ${name}? Fill in what you know.`}
            </p>
            {match !== null && (
              <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                <p className='text-muted-foreground min-w-0 text-xs wrap-break-word'>
                  From USDA: {match.description}
                </p>
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  className="relative after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-['']"
                  onClick={() => setView('pick')}
                >
                  Change
                </Button>
              </div>
            )}
            {match === null && canPrefill(ingredient) && foundMatches && (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                className="relative after:absolute after:-inset-x-1 after:-inset-y-1.5 after:content-['']"
                onClick={() => setView('pick')}
              >
                Find it in USDA
              </Button>
            )}
            <div className='grid grid-cols-2 gap-3'>
              {metricsAsked.map((cell) => (
                <div key={cell.key} className='space-y-1.5'>
                  <Label>
                    {cell.unit === '' ? cell.label : `${cell.label} (g)`}
                  </Label>
                  <Input
                    type='number'
                    inputMode='decimal'
                    min={0}
                    step='any'
                    variant='outline'
                    aria-label={`${cell.label} in 100 g of ${name}`}
                    value={getShownText(cell.key)}
                    onChange={(event) => {
                      const shownNow = Object.fromEntries(
                        metricsAsked.map((metric) => [
                          metric.key,
                          getShownText(metric.key),
                        ]),
                      );
                      if (match !== null) {
                        setChoices((current) => ({
                          ...current,
                          [gapKey]: 'NONE',
                        }));
                      }
                      setNutrition((current) => ({
                        ...current,
                        [gapKey]: {
                          ...(match !== null ? shownNow : current[gapKey]),
                          [cell.key]: event.target.value,
                        },
                      }));
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}
        {gap.kind === 'NO_PRODUCT' && (
          <StorePicker
            key={gap.ingredientId}
            uid={uid}
            value={row.storeId}
            onChange={(storeId) => {
              update(getGapKey(gap), gap, { storeId });
              if (storeId !== null) setLastStoreId(storeId);
            }}
          />
        )}
        {gap.kind === 'NOT_COMPARABLE' && product && (
          <p className='text-muted-foreground text-sm'>
            It's set up as a {formatSize(product.sizeAmount, product.sizeUnit)}{' '}
            package, which can't be compared with the amounts in your recipes.
            How big is it, in something you'd measure by weight or volume?
          </p>
        )}
        {!isNutrition && (
          <div
            className={
              gap.kind === 'NO_PRODUCT'
                ? 'grid items-start gap-3 min-[400px]:grid-cols-[1fr_1.4fr]'
                : ''
            }
          >
            {gap.kind === 'NO_PRODUCT' && (
              <div className='space-y-1.5'>
                <Label>Price</Label>
                <MoneyInput
                  variant='outline'
                  className='h-10'
                  ariaLabel={`Price of ${name}`}
                  placeholder='9.48'
                  value={row.price}
                  onChange={(price) => update(getGapKey(gap), gap, { price })}
                />
              </div>
            )}
            <div className='space-y-1.5'>
              <Label>Package size</Label>
              <div className='flex items-center gap-2'>
                <Input
                  type='number'
                  inputMode='decimal'
                  min={0}
                  step='any'
                  variant='outline'
                  aria-label={`Package size of ${name}`}
                  placeholder='3'
                  className='h-10 min-w-0'
                  value={row.sizeAmount}
                  onChange={(event) =>
                    update(getGapKey(gap), gap, {
                      sizeAmount: event.target.value,
                    })
                  }
                />
                <UnitSelect
                  value={row.sizeUnit}
                  className='w-24 shrink-0'
                  triggerClassName='h-10! py-0!'
                  onChange={(sizeUnit) =>
                    update(getGapKey(gap), gap, { sizeUnit })
                  }
                />
              </div>
            </div>
          </div>
        )}
        {!isNutrition && !isBlank(row) && draft === null && (
          <p className='text-muted-foreground text-sm'>
            {gap.kind === 'NO_PRODUCT'
              ? 'Add a store, a price and a size to save this one.'
              : 'Add a size to save this one.'}
          </p>
        )}
        {error && <p className='text-destructive text-sm'>{error}</p>}
        <ModalFooterActions
          cancelAction={
            <Button
              type='button'
              variant='secondary'
              onClick={advance}
              disabled={isSubmitting}
            >
              {isLast ? 'Skip' : 'Skip for now'}
            </Button>
          }
          rightActions={
            <Button
              type='button'
              loading={isSubmitting}
              disabled={isSubmitting || !canSave}
              onClick={() => void handleSave()}
            >
              {isLast ? 'Save' : 'Save and next'}
            </Button>
          }
        />
      </div>
    </FormSheet>
  );
}

export default FillInSheet;
