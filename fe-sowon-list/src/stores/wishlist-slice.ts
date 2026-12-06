import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { WishItem } from "@/lib/wishlist";

type WishlistTargets = Pick<WishItem, "targetPrice" | "targetDiscount">;
const initialState: { items: WishItem[]; ready: boolean } = { items: [], ready: false };

export const wishlistSlice = createSlice({
  name: "wishlist",
  initialState,
  reducers: {
    hydrated: (state, { payload }: PayloadAction<WishItem[]>) => {
      if (state.ready) return;
      state.items = payload;
      state.ready = true;
    },
    itemsAdded: (state, { payload }: PayloadAction<WishItem[]>) => {
      if (!state.ready) return;
      const existing = new Set(state.items.map((item) => item.dealID));
      for (const item of payload) {
        if (existing.has(item.dealID)) continue;
        state.items.push(item);
        existing.add(item.dealID);
      }
    },
    itemRemoved: (state, { payload }: PayloadAction<string>) => {
      const index = state.items.findIndex((item) => item.dealID === payload);
      if (index !== -1) state.items.splice(index, 1);
    },
    targetsUpdated: (state, { payload }: PayloadAction<{ id: string; patch: WishlistTargets }>) => {
      const item = state.items.find((candidate) => candidate.dealID === payload.id);
      if (item) Object.assign(item, payload.patch);
    },
  },
});
