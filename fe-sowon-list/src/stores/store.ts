import { configureStore } from "@reduxjs/toolkit";
import { searchUiSlice } from "./search-ui-slice";
import { storeCatalogSlice } from "./store-catalog-slice";

export const createAppStore = () =>
  configureStore({
    reducer: {
      searchUi: searchUiSlice.reducer,
      storeCatalog: storeCatalogSlice.reducer,
    },
  });

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
