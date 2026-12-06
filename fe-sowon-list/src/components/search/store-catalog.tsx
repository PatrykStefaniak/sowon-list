import { Button } from "@/components/common/button";
import { useStoreDraft } from "@/hooks/use-store-draft";
import { useStores } from "@/hooks/use-stores";
import { useAppSelector } from "@/stores/use-app-store";
import { StoreCatalogRegional } from "./store-catalog-regional";
import { StoreCatalogUs } from "./store-catalog-us";

export const StoreCatalog = () => {
  const retryStores = useStores();
  const { picked, clearStores } = useStoreDraft();
  const { catalog, status, error } = useAppSelector((state) => state.storeCatalog);
  const canRetry =
    status === "failed" || (status === "succeeded" && catalog?.usCatalogStatus === "unavailable");

  return (
    <div className="store-catalog">
      <div className="panel__label">// stores ({picked.length || "all"})</div>
      <StoreCatalogRegional />
      <StoreCatalogUs />
      {picked.length > 0 && (
        <Button type="button" size="sm" variant="outline" onClick={clearStores}>
          Clear store filters
        </Button>
      )}
      {(status === "idle" || status === "loading") && (
        <p className="muted" role="status">
          {catalog ? "Refreshing stores…" : "Loading stores…"}
        </p>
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
