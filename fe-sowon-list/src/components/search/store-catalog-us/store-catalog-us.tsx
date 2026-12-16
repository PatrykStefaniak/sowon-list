import { useId } from "react";
import { useAppSelector } from "@/stores/use-app-store";
import { StoreCatalogRenderer } from "@/components/search/store-catalog-renderer/store-catalog-renderer";

export const StoreCatalogUs = () => {
  const catalog = useAppSelector((state) => state.storeCatalog.catalog);
  const headingId = useId();
  if (!catalog) return null;

  return (
    <div className="store-catalog__group">
      <h2 className="panel__label" id={headingId}>
        US-only stores
      </h2>
      {catalog.usOnlyStores.length === 0 ? (
        <p className="muted">No US-only stores in the catalog.</p>
      ) : (
        <StoreCatalogRenderer stores={catalog.usOnlyStores} heading={headingId} />
      )}
    </div>
  );
};
