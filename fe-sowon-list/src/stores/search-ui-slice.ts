import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { toCatalogStoreId } from "@/lib/store-catalog";

type StoreDraft = { identity: string; picked: string[] };

const initialState: {
  identity: string | null;
  selectedIds: string[];
  selectionVersion: number;
  storeDraft: StoreDraft | null;
} = {
  identity: null,
  selectedIds: [],
  selectionVersion: 0,
  storeDraft: null,
};

export const searchUiSlice = createSlice({
  name: "searchUi",
  initialState,
  reducers: {
    searchChanged: (state, { payload }: PayloadAction<string>) => {
      if (state.storeDraft?.identity !== payload) state.storeDraft = null;
      if (state.identity === payload) return;
      state.identity = payload;
      state.selectedIds = [];
      state.selectionVersion++;
    },
    marketChanged: (state, { payload }: PayloadAction<StoreDraft>) => {
      state.storeDraft = payload;
      state.selectedIds = [];
      state.selectionVersion++;
    },
    storeToggled: (
      state,
      { payload }: PayloadAction<{ identity: string; submittedStores: string[]; id: string }>,
    ) => {
      const { identity, submittedStores, id } = payload;
      const picked =
        state.storeDraft?.identity === identity ? state.storeDraft.picked : submittedStores;
      const remaining = picked.filter(
        (storeId) => storeId !== id && toCatalogStoreId(storeId) !== id,
      );
      state.storeDraft = {
        identity,
        picked: remaining.length === picked.length ? [...picked, id] : remaining,
      };
    },
    storeFiltersCleared: (state, { payload }: PayloadAction<string>) => {
      state.storeDraft = { identity: payload, picked: [] };
    },
    selectionCleared: (state) => {
      if (state.selectedIds.length) state.selectedIds = [];
      state.selectionVersion++;
    },
    savedDealsDeselected: (
      state,
      { payload }: PayloadAction<{ selectionVersion: number; ids: string[] }>,
    ) => {
      if (state.selectionVersion !== payload.selectionVersion) return;
      const saved = new Set(payload.ids);
      state.selectedIds = state.selectedIds.filter((id) => !saved.has(id));
    },
    dealToggled: (state, { payload }: PayloadAction<{ identity: string; id: string }>) => {
      if (state.identity !== payload.identity) {
        state.identity = payload.identity;
        state.selectedIds = [];
        state.selectionVersion++;
      }
      const index = state.selectedIds.indexOf(payload.id);
      if (index === -1) state.selectedIds.push(payload.id);
      else state.selectedIds.splice(index, 1);
    },
  },
});
