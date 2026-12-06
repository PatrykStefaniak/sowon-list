import { useCallback, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { cacheStores, loadCachedStores } from "@/lib/store-catalog";
import { getStores } from "@/lib/stores.functions";
import { storeCatalogSlice } from "@/stores/store-catalog-slice";
import { useAppStore } from "@/stores/use-app-store";

export const useStores = () => {
  const appStore = useAppStore();
  const fetchStores = useServerFn(getStores);

  const loadStores = useCallback(async () => {
    const { status } = appStore.getState().storeCatalog;
    if (status === "loading" || status === "succeeded") return;

    const { requestStarted, requestSucceeded, requestFailed } = storeCatalogSlice.actions;
    appStore.dispatch(requestStarted(status === "idle" ? loadCachedStores() : undefined));
    try {
      const stores = await fetchStores();
      appStore.dispatch(requestSucceeded(stores));
      cacheStores(stores);
    } catch {
      appStore.dispatch(requestFailed("Could not load the store catalog."));
    }
  }, [appStore, fetchStores]);

  useEffect(() => {
    if (appStore.getState().storeCatalog.status === "idle") void loadStores();
  }, [appStore, loadStores]);

  return loadStores;
};
