import { useMemo, useState } from 'react';

import {
  Button,
  Form,
  FormFactories,
} from '@moondreamsdev/dreamer-ui/components';
import { useActionModal } from '@moondreamsdev/dreamer-ui/hooks';

import DeleteIconButton from '@/components/DeleteIconButton';
import FormSheet from '@/components/FormSheet';
import ModalFooterActions from '@/components/ModalFooterActions';
import { PillGroup } from '@/components/PillGroup';
import SummaryRow from '@/components/SummaryRow';
import TickMark from '@/components/TickMark';
import { useDiscardGuard } from '@/hooks/useDiscardGuard';
import { useAppSelector } from '@/store';
import { getErrorMessage } from '@/utils/errorUtils';
import ItemSearch from '@apps/pinch/components/plan/ItemSearch';
import PackageFields, {
  type PackageFieldValues,
} from '@apps/pinch/components/pantry/PackageFields';
import { usePackageActions } from '@apps/pinch/hooks/usePackageActions';
import {
  selectDefaultProducts,
  selectIngredientsById,
  selectPackages,
  selectPlannedMeals,
  selectProductsByIngredient,
  selectRecipes,
  selectRecipesById,
  selectShoppingItems,
  selectUnitSettings,
} from '@apps/pinch/store/selectors';
import type { Package, Product } from '@apps/pinch/types';
import { getIngredientUses, getPackageUnit } from '@apps/pinch/utils/gapOrder';
import {
  NO_DATE_ANSWER,
  getAnswerDate,
  getDateAnswer,
  getDefaultPlace,
  getPackageLabel,
  getPackageSeed,
  isValidPackageAmount,
  lowerFirst,
  parseAmountText,
  round2,
} from '@apps/pinch/utils/packages';
import { getPantryPickIds } from '@apps/pinch/utils/pickerSuggestions';
import {
  formatReadableSize,
  formatSize,
} from '@apps/pinch/utils/productFormat';
import { getShopSection } from '@apps/pinch/utils/shopping';

const { custom } = FormFactories;

interface JustAdded {
  id: string;
  text: string;
}

interface PackageFormSheetProps {
  uid: string;
  /** The package being changed; null adds one. */
  pkg: Package | null;
  /** Adding with the ingredient already known (from its drawer); null asks what it is first. */
  ingredientId: string | null;
  onClose: () => void;
  /** Called with what was written, so the screen behind can show where it went. */
  onAdded?: (added: Package) => void;
}

function PackageFormSheet({
  uid,
  pkg,
  ingredientId: startIngredientId,
  onClose,
  onAdded,
}: PackageFormSheetProps) {
  const { confirm } = useActionModal();
  const { isReady, loadError, add, edit, remove, undoAdd } =
    usePackageActions(uid);
  const ingredientsById = useAppSelector(selectIngredientsById);
  const units = useAppSelector(selectUnitSettings);
  const productsByIngredient = useAppSelector(selectProductsByIngredient);
  const defaultProducts = useAppSelector(selectDefaultProducts);
  const recipes = useAppSelector(selectRecipes);
  const recipesById = useAppSelector(selectRecipesById);
  const plannedMeals = useAppSelector(selectPlannedMeals);
  const packages = useAppSelector(selectPackages);
  const shoppingItems = useAppSelector(selectShoppingItems);
  const isShoppingLoaded = useAppSelector(
    (state) => state.pinch.shopping.isLoaded,
  );
  const getStart = (id: string | null) => {
    const ingredient = id === null ? undefined : ingredientsById.get(id);
    const seed = id === null ? null : getPackageSeed(packages, id);
    const product = id === null ? undefined : defaultProducts.get(id);
    const seededProduct = (
      id === null ? [] : (productsByIngredient.get(id) ?? [])
    ).find((known) => known.id === seed?.productId);
    return {
      productId:
        seed === null ? (product?.id ?? null) : (seededProduct?.id ?? null),
      values: {
        amountText: String(seed?.amount ?? product?.sizeAmount ?? ''),
        unit:
          seed?.unit ??
          product?.sizeUnit ??
          getPackageUnit(
            id === null
              ? undefined
              : getIngredientUses(
                  recipes,
                  plannedMeals,
                  recipesById,
                  ingredientsById,
                ).get(id),
            ingredient,
          ),
        place: seed?.place ?? getDefaultPlace(getShopSection(ingredient)),
        date: NO_DATE_ANSWER,
      } satisfies PackageFieldValues,
    };
  };
  const [ingredientId, setIngredientId] = useState<string | null>(
    pkg?.ingredientId ?? startIngredientId,
  );
  const [productId, setProductId] = useState<string | null>(
    pkg ? pkg.productId : getStart(startIngredientId).productId,
  );
  const [values, setValues] = useState<PackageFieldValues>(() =>
    pkg
      ? {
          amountText: String(round2(pkg.amount)),
          unit: pkg.unit,
          place: pkg.place,
          date: getDateAnswer(pkg.expiresAt),
        }
      : getStart(startIngredientId).values,
  );
  const [justAdded, setJustAdded] = useState<JustAdded | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const snapshot = JSON.stringify({ ingredientId, productId, values });
  const [baseline, setBaseline] = useState(snapshot);
  const requestClose = useDiscardGuard({
    isDirty: snapshot !== baseline,
    isBusy: isSubmitting,
    onClose,
  });

  const ingredient =
    ingredientId === null ? undefined : ingredientsById.get(ingredientId);
  const name = ingredient?.name ?? pkg?.ingredientName ?? '';
  const packs = (
    ingredientId === null ? [] : (productsByIngredient.get(ingredientId) ?? [])
  ).reduce<Product[]>(
    (distinct, product) =>
      distinct.some(
        (known) =>
          known.sizeAmount === product.sizeAmount &&
          known.sizeUnit === product.sizeUnit,
      )
        ? distinct
        : [...distinct, product],
    [],
  );
  const amount = parseAmountText(values.amountText);
  const answer = getAnswerDate(values.date);

  const getNote = () => {
    if (loadError !== null)
      return "Your pantry couldn't load, so adding is paused.";
    if (!isReady) return 'Loading your pantry…';
    if (ingredientId === null || name === '') return 'Pick what it is.';
    if (!isValidPackageAmount(amount)) return 'Say how much there is.';
    return answer.isAnswered
      ? null
      : 'Choose when it expires, or pick No date.';
  };
  const note = getNote();
  const canSave = note === null && !isSubmitting;
  const suggestedIds = useMemo(
    () =>
      pkg === null && isReady && isShoppingLoaded
        ? getPantryPickIds(shoppingItems, packages)
        : [],
    [pkg, isReady, isShoppingLoaded, shoppingItems, packages],
  );

  const handlePick = (id: string) => {
    const start = getStart(id);
    setIngredientId(id);
    setProductId(start.productId);
    setJustAdded(null);
    setError(null);
    setValues((current) => ({ ...start.values, date: current.date }));
  };

  const handlePack = (id: string) => {
    const pack = packs.find((product) => product.id === id);
    if (!pack) return;

    setProductId(pack.id);
    setValues((current) => ({
      ...current,
      amountText: String(pack.sizeAmount),
      unit: pack.sizeUnit,
    }));
  };

  const handleSubmit = async (isAnother: boolean) => {
    if (!canSave || ingredientId === null) return;

    setError(null);
    setIsSubmitting(true);
    try {
      if (pkg) {
        await edit(pkg, {
          amount,
          unit: values.unit,
          place: values.place,
          expiresAt: answer.expiresAt,
          productId,
          ingredientName: name,
        });
        onClose();
        return;
      }
      const [created] = add([
        {
          ingredientId,
          ingredientName: name,
          productId,
          amount,
          unit: values.unit,
          place: values.place,
          expiresAt: answer.expiresAt,
        },
      ]);
      onAdded?.(created);
      if (!isAnother) {
        onClose();
        return;
      }
      setJustAdded({
        id: created.id,
        text: [
          `${name} ${formatReadableSize(created.amount, created.unit, units)}`,
          lowerFirst(getPackageLabel(created.expiresAt) ?? 'no date'),
        ].join(', '),
      });
      setValues((current) => ({ ...current, date: NO_DATE_ANSWER }));
      setBaseline(
        JSON.stringify({
          ingredientId,
          productId,
          values: { ...values, date: NO_DATE_ANSWER },
        }),
      );
      setIsSubmitting(false);
    } catch (saveError) {
      setError(getErrorMessage(saveError, 'Unable to save this.'));
      setIsSubmitting(false);
    }
  };

  const handleUndoAdded = async () => {
    if (justAdded === null) return;

    const { id } = justAdded;
    setJustAdded(null);
    try {
      await undoAdd(id);
    } catch (undoError) {
      setError(getErrorMessage(undoError, "Couldn't undo that."));
    }
  };

  const handleDelete = async () => {
    if (!pkg) return;

    const isConfirmed = await confirm({
      title: `Delete this ${name}?`,
      message: `It and its history are erased, and this can't be undone. If you used it or threw it out, say so from the package instead.`,
      confirmText: 'Delete',
      destructive: true,
    });
    if (!isConfirmed) return;

    setIsSubmitting(true);
    try {
      await remove(pkg);
      onClose();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, 'Unable to delete this.'));
      setIsSubmitting(false);
    }
  };

  const fields = [
    custom({
      name: 'details',
      label: '',
      renderComponent: () => (
        <div className='space-y-4'>
          {packs.length > 1 && (
            <div className='space-y-1'>
              <p className='text-muted-foreground text-xs'>Which pack</p>
              <PillGroup
                label='Which pack'
                options={packs.map((product) => ({
                  value: product.id,
                  label: formatSize(product.sizeAmount, product.sizeUnit),
                }))}
                value={productId}
                onChange={handlePack}
              />
            </div>
          )}
          <PackageFields value={values} onChange={setValues} name={name} />
          {pkg === null && (
            <Button
              type='button'
              variant='secondary'
              className='h-11 w-full'
              disabled={!canSave}
              onClick={() => void handleSubmit(true)}
            >
              Add another
            </Button>
          )}
        </div>
      ),
    }),
  ];

  return (
    <FormSheet isOpen onClose={requestClose} title='Package'>
      <div className='grid gap-4'>
        {justAdded !== null && (
          <div
            role='status'
            className='bg-accent/60 border-border flex items-center gap-3 rounded-2xl border py-2 pr-2 pl-3'
          >
            <TickMark />
            <span className='min-w-0 flex-1 text-sm font-medium text-pretty'>
              Added {justAdded.text}
            </span>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              className="relative h-9 shrink-0 rounded-full px-4 after:absolute after:-inset-0.5 after:content-['']"
              onClick={() => void handleUndoAdded()}
            >
              Undo
            </Button>
          </div>
        )}
        {ingredientId === null || name === '' ? (
          <div className='space-y-3'>
            <p className='font-medium'>What did you bring home?</p>
            <ItemSearch
              uid={uid}
              onPick={handlePick}
              suggestions={{ caption: 'Bought lately', ids: suggestedIds }}
              isCapped
              autoFocus
            />
          </div>
        ) : (
          <>
            <SummaryRow
              label='What it is'
              ariaLabel={`${name}. Pick something else`}
              onClick={pkg === null ? () => setIngredientId(null) : undefined}
            >
              {name}
            </SummaryRow>
            <Form
              id='pinch-package'
              form={fields}
              initialData={{ details: '' }}
              columns={1}
              onSubmit={() => {
                void handleSubmit(false);
              }}
              submitButton={
                <ModalFooterActions
                  note={note}
                  leftActions={
                    pkg && (
                      <DeleteIconButton
                        label={`Delete ${name}`}
                        disabled={isSubmitting}
                        onClick={() => void handleDelete()}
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
                      {justAdded === null ? 'Cancel' : 'Done'}
                    </Button>
                  }
                  rightActions={
                    <Button
                      type='submit'
                      loading={isSubmitting}
                      disabled={!canSave}
                    >
                      {pkg ? 'Save' : 'Add'}
                    </Button>
                  }
                />
              }
            />
          </>
        )}
        {error && (
          <p className='text-destructive text-sm' role='alert'>
            {error}
          </p>
        )}
      </div>
    </FormSheet>
  );
}

export default PackageFormSheet;
