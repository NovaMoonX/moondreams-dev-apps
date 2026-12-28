import { ToastProvider } from '@moondreamsdev/dreamer-ui/providers';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import CatAnniversaryBanners from '@apps/nine-lives/components/CatAnniversaryBanners';
import CatPillSelector from '@apps/nine-lives/components/CatPillSelector';
import CatsSection from '@apps/nine-lives/components/CatsSection';
import { AttentionFocusContext } from '@apps/nine-lives/context/attentionFocusContext';
import { setCats } from '@apps/nine-lives/store/slices/catsSlice';
import type { Cat } from '@apps/nine-lives/types';
import { ActionModalProvider } from '@contexts/ActionModalContext';
import { AuthContext, type AuthContextValue } from '@/hooks/useAuth';
import { store } from '@/store';

import './harness.css';

// Made-up cats only. The photo is a drawing, so nothing here comes from anyone's account.
const photo = `data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 200'><rect width='200' height='200' fill='#8fb8c9'/><path d='M48 96 44 34 86 62h28l42-28-4 62a54 54 0 1 1-104 0Z' fill='#e39a4b'/><circle cx='78' cy='104' r='9' fill='#26323a'/><circle cx='122' cy='104' r='9' fill='#26323a'/><path d='m100 122-8-8h16Z' fill='#b5545c'/></svg>",
)}`;
const cat = (id: string, name: string, breed: string, photoURL: string | null, birth: string, adopted: string): Cat => ({
  id,
  householdId: 'sample',
  name,
  originalName: null,
  photoURL,
  dateOfBirth: Date.parse(birth),
  isDateOfBirthEstimated: false,
  sex: 'female',
  breed,
  coatColors: null,
  lifestyle: null,
  microchipNumber: null,
  microchipServiceURL: null,
  rabiesTagNumber: null,
  isSpayedNeutered: true,
  spayedNeuteredAt: null,
  shelterOrigin: null,
  adoptedAt: Date.parse(adopted),
  adoptionProfileURL: null,
  otherLinks: null,
  customKeyDates: null,
  diet: null,
  currentClinicId: null,
  insurance: null,
  personalityTraits: null,
  notes: null,
  reminderIds: [],
  createdBy: 'sample',
  createdAt: 0,
  lastEditedAt: 0,
});
const cats = [
  cat('biscuit', 'Biscuit', 'Domestic Shorthair', photo, '2022-12-31', '2023-12-26'),
  cat('juniper', 'Juniper', 'Maine Coon', null, '2021-12-30', '2022-12-27'),
];
store.dispatch(setCats(cats));

const auth = { user: null, loading: false, isAdmin: false, rememberedAccounts: [] } as unknown as AuthContextValue;
const options = cats.map(({ id, name, photoURL }) => ({ value: id, label: name, photoURL }));

function Screen() {
  const [value, setValue] = useState(['biscuit']);
  return (
    <main className='bg-background text-foreground min-h-dvh space-y-4 p-4'>
      <div data-shot='banners'>
        <CatAnniversaryBanners householdId='sample' />
      </div>
      <div data-shot='cats'>
        <CatsSection householdId='sample' />
      </div>
      <div data-shot='picker' className='bg-card border-border space-y-3 rounded-lg border p-4'>
        <CatPillSelector catOptions={options} value={value} onValueChange={setValue} />
        <CatPillSelector catOptions={options} value={value} onValueChange={setValue} size='sm' />
      </div>
    </main>
  );
}

const router = createMemoryRouter([{ path: '*', element: <Screen /> }]);
const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <ActionModalProvider>
            <AuthContext.Provider value={auth}>
              <AttentionFocusContext.Provider value={{ focusRequest: null, requestFocus: () => undefined }}>
                <RouterProvider router={router} />
              </AttentionFocusContext.Provider>
            </AuthContext.Provider>
          </ActionModalProvider>
        </ToastProvider>
      </QueryClientProvider>
    </Provider>,
  );
}
