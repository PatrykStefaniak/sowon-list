import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { CatalogSnapshot } from "@/lib/store-catalog";

const initialState: {
  catalog: CatalogSnapshot | null;
  status: "idle" | "loading" | "succeeded" | "failed";
  error: string | null;
} = {
  catalog: null,
  status: "idle",
  error: null,
};

export const storeCatalogSlice = createSlice({
  name: "storeCatalog",
  initialState,
  reducers: {
    requestStarted: (state, { payload }: PayloadAction<CatalogSnapshot | undefined>) => {
      state.status = "loading";
      state.error = null;
      if (payload !== undefined) state.catalog = payload;
    },
    requestSucceeded: (state, { payload }: PayloadAction<CatalogSnapshot>) => {
      state.status = "succeeded";
      state.catalog = payload;
    },
    requestFailed: (state, { payload }: PayloadAction<string>) => {
      state.status = "failed";
      state.error = payload;
    },
  },
});
