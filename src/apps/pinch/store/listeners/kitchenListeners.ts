import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';

import { db } from '@/lib/firebase/config';
import type {
  Collection,
  Container,
  Cook,
  Family,
  Idea,
  IngredientRecord,
  KitchenSettings,
  Meal,
  Package,
  PinchSettings,
  PinchOutsideChange,
  PinchShare,
  PlannedMeal,
  Product,
  Recipe,
  RecipeNote,
  ShoppingItem,
  Source,
  Store,
} from '@apps/pinch/types';

const kitchenCollection = (uid: string, name: string) =>
  collection(db, 'apps', 'pinch', 'kitchens', uid, name);

export function startIngredientsListener(
  uid: string,
  onChange: (records: IngredientRecord[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'ingredients'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((document) => document.data() as IngredientRecord),
      ),
    onError,
  );
}

export function startFamiliesListener(
  uid: string,
  onChange: (families: Family[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'families'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Family)),
    onError,
  );
}

export function startStoresListener(
  uid: string,
  onChange: (stores: Store[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'stores'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Store)),
    onError,
  );
}

export function startProductsListener(
  uid: string,
  onChange: (products: Product[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'products'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Product)),
    onError,
  );
}

/** Lines saved before a field existed read it as null, as every reader expects. */
export const readRecipe = (recipe: Recipe): Recipe => ({
  ...recipe,
  ingredients: recipe.ingredients.map((line) => ({
    ...line,
    adaptedFrom: line.adaptedFrom ?? null,
    freeText: line.freeText ?? null,
    amountText: line.amountText ?? null,
  })),
});

export function startRecipesListener(
  uid: string,
  onChange: (recipes: Recipe[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'recipes'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((document) => readRecipe(document.data() as Recipe)),
      ),
    onError,
  );
}

const readSource = (source: Source): Source => ({
  ...source,
  imagePath: source.imagePath ?? null,
  channelImageUrl: source.channelImageUrl ?? null,
  channelCheckedAt: source.channelCheckedAt ?? null,
});

export function startSourcesListener(
  uid: string,
  onChange: (sources: Source[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'sources'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((document) => readSource(document.data() as Source)),
      ),
    onError,
  );
}

export function startCollectionsListener(
  uid: string,
  onChange: (collections: Collection[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'collections'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Collection)),
    onError,
  );
}

export function startShoppingListener(
  uid: string,
  onChange: (items: ShoppingItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'shoppingItems'),
    (snapshot) =>
      onChange(
        snapshot.docs.map((document) => {
          const item = document.data() as ShoppingItem;
          return {
            ...item,
            amountText: item.amountText ?? null,
            freeText: item.freeText ?? null,
            shopSection: item.shopSection ?? null,
          };
        }),
      ),
    onError,
  );
}

export function startIdeasListener(
  uid: string,
  onChange: (ideas: Idea[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'ideas'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Idea)),
    onError,
  );
}

export function startCooksListener(
  uid: string,
  onChange: (cooks: Cook[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'cooks'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Cook)),
    onError,
  );
}

export function startContainersListener(
  uid: string,
  onChange: (containers: Container[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      kitchenCollection(uid, 'containers'),
      where('status', '==', 'IN_STOCK'),
    ),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Container)),
    onError,
  );
}

export function startPackagesListener(
  uid: string,
  onChange: (packages: Package[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      kitchenCollection(uid, 'packages'),
      where('status', '==', 'IN_STOCK'),
    ),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Package)),
    onError,
  );
}

export function startNotesListener(
  uid: string,
  onChange: (notes: RecipeNote[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'notes'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as RecipeNote)),
    onError,
  );
}

export function startSettingsListener(
  uid: string,
  onChange: (settings: KitchenSettings | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'apps', 'pinch', 'kitchens', uid),
    (snapshot) =>
      onChange(snapshot.exists() ? (snapshot.data() as KitchenSettings) : null),
    onError,
  );
}

/** The person's reminders and keeping days: one document at their own uid, absent until Pinch first opens for them or they change something. */
export function startPinchSettingsListener(
  uid: string,
  onChange: (settings: PinchSettings | null) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'apps', 'pinch', 'settings', uid),
    (snapshot) =>
      onChange(snapshot.exists() ? (snapshot.data() as PinchSettings) : null),
    onError,
  );
}

/** The planned meals whose day falls in `[start, end)`, both stored dates (UTC midnight). */
export function startPlannedMealsListener(
  uid: string,
  window: { start: number; end: number },
  onChange: (plannedMeals: PlannedMeal[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      kitchenCollection(uid, 'plannedMeals'),
      where('date', '>=', window.start),
      where('date', '<', window.end),
    ),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as PlannedMeal)),
    onError,
  );
}

export function startMealsListener(
  uid: string,
  onChange: (meals: Meal[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    kitchenCollection(uid, 'meals'),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as Meal)),
    onError,
  );
}

/** The links this person made. The shared copies sit where only the server reads them. */
export function startSharesListener(
  uid: string,
  onChange: (shares: PinchShare[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      collection(db, 'apps', 'pinch', 'shares'),
      where('ownerUid', '==', uid),
    ),
    (snapshot) =>
      onChange(snapshot.docs.map((document) => document.data() as PinchShare)),
    onError,
  );
}

/** What outside assistants changed in the last 30 days, newest first; the server writes it and only this person reads it. */
export function startOutsideChangesListener(
  uid: string,
  since: number,
  onChange: (changes: PinchOutsideChange[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    query(
      kitchenCollection(uid, 'outsideChanges'),
      where('createdAt', '>', since),
      orderBy('createdAt', 'desc'),
      limit(50),
    ),
    (snapshot) =>
      onChange(
        snapshot.docs.map((document) => document.data() as PinchOutsideChange),
      ),
    onError,
  );
}
