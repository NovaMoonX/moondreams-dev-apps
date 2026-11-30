import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { RootState } from '@/store';
import { resetAllState } from '@/store/actions/globalActions';
import {
  addHeldListsCases,
  deliverHeld,
  emptyHeldList,
  type HeldList,
} from '@/store/heldLists';
import { goingOnceHeldActions } from '@apps/going-once/store/heldLists';
import type {
  Bundle,
  Inquiry,
  Item,
  Sale,
  SaleEmailInvite,
  SaleHousehold,
} from '@apps/going-once/types';

type LoadStatus = 'loading' | 'ready' | 'error';

export interface RemovedFrom {
  saleId: string;
  name: string | null;
  ownerUid: string | null;
}

export interface GoingOnceState {
  sales: { items: Sale[]; status: LoadStatus };
  /** The sale on screen, read on its own so it stays current while its tabs are open. */
  openSale: { sale: Sale | null; status: LoadStatus };
  /** Tagged with the sale they were read for, so a stale list is never shown. */
  items: { saleId: string | null; items: Item[]; status: LoadStatus };
  /** Tagged with the sale they were read for, like the things. */
  bundles: { saleId: string | null; items: Bundle[]; status: LoadStatus };
  hold: HeldList<Item>;
  bundleHold: HeldList<Bundle>;
  inquiries: {
    saleId: string | null;
    new: { items: Inquiry[]; status: LoadStatus };
    handled: { items: Inquiry[]; status: LoadStatus };
  };
  /** Invitations addressed to the signed-in person's verified email. */
  myInvites: SaleEmailInvite[];
  /** The open sale's waiting invitations, tagged with the sale they were read for. */
  saleInvites: { saleId: string | null; invites: SaleEmailInvite[] };
  /** The sale the person was just taken off (or followed an old link to), kept once its data is cleared; the name and seller are null when the sale was never read. */
  removedFrom: RemovedFrom | null;
  /** The sales whose interest push this person turned off; `null` until it is read. */
  pushOffSaleIds: string[] | null;
  /** The seller's household answers that new sales start from; `null` until answered (or read). */
  householdDefaults: SaleHousehold | null;
  /** A sale the person is leaving right now, so the departure is not shown as a removal. */
  leavingSaleId: string | null;
  /** Photos being saved right now, by thing, so its row can say so. */
  photoUploads: Record<string, number>;
  /** Raised by Try again; the listeners restart when it changes. */
  loadAttempt: number;
}

const initialState: GoingOnceState = {
  sales: { items: [], status: 'loading' },
  openSale: { sale: null, status: 'loading' },
  items: { saleId: null, items: [], status: 'loading' },
  bundles: { saleId: null, items: [], status: 'loading' },
  hold: emptyHeldList<Item>(),
  bundleHold: emptyHeldList<Bundle>(),
  inquiries: {
    saleId: null,
    new: { items: [], status: 'loading' },
    handled: { items: [], status: 'loading' },
  },
  myInvites: [],
  saleInvites: { saleId: null, invites: [] },
  removedFrom: null,
  pushOffSaleIds: null,
  householdDefaults: null,
  leavingSaleId: null,
  photoUploads: {},
  loadAttempt: 0,
};

export const goingOnceSlice = createSlice({
  name: 'goingOnce',
  initialState,
  reducers: {
    setSales(state, action: PayloadAction<Sale[]>) {
      state.sales = { items: action.payload, status: 'ready' };
    },
    setSalesError(state) {
      state.sales.status = 'error';
    },
    upsertSale(state, action: PayloadAction<Sale>) {
      state.sales.items = [
        ...state.sales.items.filter((sale) => sale.id !== action.payload.id),
        action.payload,
      ];
    },
    removeSale(state, action: PayloadAction<string>) {
      state.sales.items = state.sales.items.filter(
        (sale) => sale.id !== action.payload,
      );
    },
    setOpenSale(state, action: PayloadAction<Sale | null>) {
      state.openSale = { sale: action.payload, status: 'ready' };
    },
    setOpenSaleError(state) {
      state.openSale.status = 'error';
    },
    clearOpenSale(state) {
      state.openSale = initialState.openSale;
    },
    setItems(state, action: PayloadAction<{ saleId: string; items: Item[] }>) {
      const { saleId, items } = action.payload;
      if (state.items.saleId !== saleId) state.hold = emptyHeldList();
      state.items = {
        saleId,
        items: deliverHeld(state.hold, items, () => true),
        status: 'ready',
      };
    },
    setItemsError(state) {
      if (state.hold.deliveredAt !== null)
        state.items.items = state.hold.incoming;
      state.hold = emptyHeldList();
      state.items.status = 'error';
    },
    clearItems(state) {
      state.hold = emptyHeldList();
      state.items = initialState.items;
    },
    setBundles(
      state,
      action: PayloadAction<{ saleId: string; bundles: Bundle[] }>,
    ) {
      const { saleId, bundles } = action.payload;
      if (state.bundles.saleId !== saleId) state.bundleHold = emptyHeldList();
      state.bundles = {
        saleId,
        items: deliverHeld(state.bundleHold, bundles, () => true),
        status: 'ready',
      };
    },
    setBundlesError(state, action: PayloadAction<string>) {
      if (
        state.bundles.saleId === action.payload &&
        state.bundleHold.deliveredAt !== null
      )
        state.bundles.items = state.bundleHold.incoming;
      state.bundleHold = emptyHeldList();
      state.bundles =
        state.bundles.saleId === action.payload
          ? { ...state.bundles, status: 'error' }
          : { saleId: action.payload, items: [], status: 'error' };
    },
    clearBundles(state) {
      state.bundleHold = emptyHeldList();
      state.bundles = initialState.bundles;
    },
    setInquiries(
      state,
      action: PayloadAction<{
        saleId: string;
        list: 'new' | 'handled';
        items: Inquiry[];
      }>,
    ) {
      const { saleId, list, items } = action.payload;
      if (state.inquiries.saleId !== saleId)
        state.inquiries = { ...initialState.inquiries, saleId };
      state.inquiries[list] = { items, status: 'ready' };
    },
    setInquiriesError(
      state,
      action: PayloadAction<{ saleId: string; list: 'new' | 'handled' }>,
    ) {
      const { saleId, list } = action.payload;
      if (state.inquiries.saleId !== saleId)
        state.inquiries = { ...initialState.inquiries, saleId };
      state.inquiries[list].status = 'error';
    },
    clearInquiries(state) {
      state.inquiries = initialState.inquiries;
    },
    setMyInvites(state, action: PayloadAction<SaleEmailInvite[]>) {
      state.myInvites = action.payload;
    },
    setSaleInvites(
      state,
      action: PayloadAction<{ saleId: string; invites: SaleEmailInvite[] }>,
    ) {
      state.saleInvites = action.payload;
    },
    clearSaleInvites(state) {
      state.saleInvites = initialState.saleInvites;
    },
    setRemovedFrom(state, action: PayloadAction<RemovedFrom | null>) {
      state.removedFrom = action.payload;
    },
    setPushOffSaleIds(state, action: PayloadAction<string[] | null>) {
      state.pushOffSaleIds = action.payload;
    },
    setHouseholdDefaults(state, action: PayloadAction<SaleHousehold | null>) {
      state.householdDefaults = action.payload;
    },
    setLeavingSaleId(state, action: PayloadAction<string | null>) {
      state.leavingSaleId = action.payload;
    },
    retryLoading(state) {
      state.loadAttempt += 1;
      if (state.sales.status === 'error') state.sales.status = 'loading';
      if (state.openSale.status === 'error') state.openSale.status = 'loading';
      if (state.items.status === 'error') state.items.status = 'loading';
      if (state.bundles.status === 'error') state.bundles.status = 'loading';
      if (state.inquiries.new.status === 'error')
        state.inquiries.new.status = 'loading';
      if (state.inquiries.handled.status === 'error')
        state.inquiries.handled.status = 'loading';
    },
    photoUploadStarted(state, action: PayloadAction<string>) {
      state.photoUploads[action.payload] =
        (state.photoUploads[action.payload] ?? 0) + 1;
    },
    photoUploadEnded(state, action: PayloadAction<string>) {
      const left = (state.photoUploads[action.payload] ?? 0) - 1;
      if (left > 0) state.photoUploads[action.payload] = left;
      else delete state.photoUploads[action.payload];
    },
  },
  extraReducers: (builder) => {
    builder.addCase(resetAllState, () => initialState);
    addHeldListsCases<GoingOnceState>(builder, goingOnceHeldActions, [
      {
        kind: 'items',
        holdOf: (state) => state.hold,
        belongs: () => true,
        show: (state, list) => {
          state.items.items = list as Item[];
        },
        accepts: (state, scope) =>
          state.items.status === 'ready' && state.items.saleId === scope,
      },
      {
        kind: 'bundles',
        holdOf: (state) => state.bundleHold,
        belongs: () => true,
        show: (state, list) => {
          state.bundles.items = list as Bundle[];
        },
        accepts: (state, scope) =>
          state.bundles.status === 'ready' && state.bundles.saleId === scope,
      },
    ]);
  },
});

export const {
  setSales,
  setSalesError,
  upsertSale,
  removeSale,
  setOpenSale,
  setOpenSaleError,
  clearOpenSale,
  setItems,
  setItemsError,
  clearItems,
  setBundles,
  setBundlesError,
  clearBundles,
  setInquiries,
  setInquiriesError,
  clearInquiries,
  setMyInvites,
  setSaleInvites,
  clearSaleInvites,
  setRemovedFrom,
  setPushOffSaleIds,
  setHouseholdDefaults,
  setLeavingSaleId,
  retryLoading,
  photoUploadStarted,
  photoUploadEnded,
} = goingOnceSlice.actions;
export const goingOnceReducer = goingOnceSlice.reducer;

export const selectGoingOnce = (state: RootState): GoingOnceState =>
  state.goingOnce;
