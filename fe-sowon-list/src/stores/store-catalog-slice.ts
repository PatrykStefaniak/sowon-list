import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { CatalogStore } from "@/lib/store-catalog";

const initialState: {
  stores: CatalogStore[];
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
} = {
  stores: [],
  status: "idle",
  error: null,
};

export const storeCatalogSlice = createSlice({
  name: "storeCatalog",
  initialState,
  reducers: {
    requestStarted: (state, { payload }: PayloadAction<CatalogStore[] | undefined>) => {
      state.status = "loading";
      state.error = null;
      if (payload !== undefined) state.stores = payload;
    },
    requestSucceeded: (state, { payload }: PayloadAction<CatalogStore[]>) => {
      state.status = "succeeded";
      state.stores = payload;
    },
    requestFailed: (state, { payload }: PayloadAction<string>) => {
      state.status = "failed";
      state.error = payload;
    },
  },
});
