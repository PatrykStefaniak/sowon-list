import { useId } from "react";
import { useAppSelector } from "@/stores/use-app-store";
import { StoreCatalogRenderer } from "@/components/search/store-catalog-renderer/store-catalog-renderer";

export const StoreCatalogRegional = ({ region }: { region: string }) => {
  const regionalStores = useAppSelector((state) => state.storeCatalog.catalog?.regionalStores);
  const headingId = useId();
  if (!regionalStores) return null;

  return (
    <div className="store-catalog__group">
      <h2 className="panel__label" id={headingId}>
        Regional stores
      </h2>
      {regionalStores.length > 0 ? (
        <StoreCatalogRenderer
          stores={regionalStores.map((store) => ({
            ...store,
            disabled: !store.searchAvailable || !store.markets[region],
          }))}
          heading={headingId}
        />
      ) : (
        <p className="muted">No regional stores in the catalog.</p>
      )}
    </div>
  );
};
