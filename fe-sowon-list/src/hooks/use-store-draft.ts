import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import { toCatalogStoreId } from "@/lib/store-catalog";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";

export const useStoreDraft = () => {
  const { q, stores: submittedStores = [], region = "US" } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, submittedStores, region);
  const dispatch = useAppDispatch();
  const draft = useAppSelector((state) => state.searchUi.storeDraft);
  const usOnlyStores = useAppSelector((state) => state.storeCatalog.catalog?.usOnlyStores);
  const storeIds = draft?.identity === identity ? draft.picked : submittedStores;
  const picked = [
    ...new Set(
      storeIds.map((id) => {
        const catalogId = toCatalogStoreId(id);
        return usOnlyStores?.some((store) => store.id === catalogId) ? catalogId : id;
      }),
    ),
  ];

  return {
    picked,
    toggleStore: (id: string) => {
      dispatch(searchUiSlice.actions.storeToggled({ identity, submittedStores, id }));
    },
    clearStores: () => {
      dispatch(searchUiSlice.actions.storeFiltersCleared(identity));
    },
  };
};
