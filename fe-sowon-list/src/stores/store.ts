import { configureStore, createListenerMiddleware, isAnyOf } from "@reduxjs/toolkit";
import { searchUiSlice } from "./search-ui-slice";
import { storeCatalogSlice } from "./store-catalog-slice";
import { wishlistSlice } from "./wishlist-slice";
import { saveWishlist } from "@/lib/wishlist";

export const createAppStore = () => {
  const listener = createListenerMiddleware();
  const store = configureStore({
    reducer: {
      searchUi: searchUiSlice.reducer,
      storeCatalog: storeCatalogSlice.reducer,
      wishlist: wishlistSlice.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().prepend(listener.middleware),
  });

  listener.startListening.withTypes<ReturnType<typeof store.getState>>()({
    matcher: isAnyOf(
      wishlistSlice.actions.itemsAdded,
      wishlistSlice.actions.itemRemoved,
      wishlistSlice.actions.targetsUpdated,
    ),
    effect: (_action, api) => {
      const previous = api.getOriginalState().wishlist.items;
      const { items, ready } = api.getState().wishlist;
      if (ready && items !== previous) saveWishlist(items);
    },
  });

  return store;
};

export type AppStore = ReturnType<typeof createAppStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
