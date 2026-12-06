import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

const initialState: { identity: string | null; selectedIds: string[] } = {
  identity: null,
  selectedIds: [],
};

export const searchUiSlice = createSlice({
  name: "searchUi",
  initialState,
  reducers: {
    searchChanged: (state, { payload }: PayloadAction<string>) => {
      if (state.identity === payload) return;
      state.identity = payload;
      state.selectedIds = [];
    },
    selectionCleared: (state) => {
      if (state.selectedIds.length) state.selectedIds = [];
    },
    dealToggled: (state, { payload }: PayloadAction<{ identity: string; id: string }>) => {
      if (state.identity !== payload.identity) {
        state.identity = payload.identity;
        state.selectedIds = [];
      }
      const index = state.selectedIds.indexOf(payload.id);
      if (index === -1) state.selectedIds.push(payload.id);
      else state.selectedIds.splice(index, 1);
    },
  },
});
