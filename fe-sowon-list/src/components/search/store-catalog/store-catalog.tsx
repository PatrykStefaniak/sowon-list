import { Button } from "@/components/common/button/button";
import { useStoreDraft } from "@/hooks/use-store-draft";
import { useStores } from "@/hooks/use-stores";
import { useAppSelector } from "@/stores/use-app-store";
import { StoreCatalogRegional } from "@/components/search/store-catalog-regional/store-catalog-regional";
import { StoreCatalogUs } from "@/components/search/store-catalog-us/store-catalog-us";
import { LoadingSpinner } from "@/components/common/loading-spinner/loading-spinner";
import "./store-catalog.scss";

export const StoreCatalog = ({ region }: { region: string }) => {
  const retryStores = useStores();
  const { picked, clearStores } = useStoreDraft();
  const { catalog, status, error } = useAppSelector((state) => state.storeCatalog);
  const canRetry =
    status === "failed" ||
    (region === "US" && status === "succeeded" && catalog?.usCatalogStatus === "unavailable");

  return (
    <div className="store-catalog">
      <div className="store-catalog__head">
        <div className="panel__label">// stores ({picked.length || "all"})</div>
        {picked.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={clearStores}>
            Clear store filters
          </Button>
        )}
      </div>
      <StoreCatalogRegional region={region} />
      {region === "US" && <StoreCatalogUs />}
      {(status === "idle" || status === "loading") && (
        <div className="muted" role="status">
          <LoadingSpinner startText={catalog ? "Refreshing stores" : "Loading stores..."} />
        </div>
      )}
      {status === "failed" && (
        <p className="error" role="alert">
          {error}
          {catalog && " Showing the last loaded store list."}
        </p>
      )}
      {canRetry && (
        <Button type="button" size="sm" variant="outline" onClick={() => void retryStores()}>
          Retry loading stores
        </Button>
      )}
    </div>
  );
};
