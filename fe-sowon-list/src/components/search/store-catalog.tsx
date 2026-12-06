import { Button } from "@/components/common/button";
import { useAppSelector } from "@/stores/use-app-store";

type StoreCatalogProps = {
  picked: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
  onRetry: () => Promise<void>;
};

export const StoreCatalog = ({ picked, onToggle, onClear, onRetry }: StoreCatalogProps) => {
  const { stores, status, error } = useAppSelector((state) => state.storeCatalog);

  return (
    <div className="store-catalog">
      <div className="panel__label">// stores ({picked.length || "all"})</div>
      {stores.length > 0 && (
        <ul className="stores" aria-label="Store catalog">
          {stores.map((store) => (
            <li key={store.id}>
              <button
                type="button"
                className="chip"
                aria-pressed={picked.includes(store.id)}
                onClick={() => onToggle(store.id)}
              >
                {store.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked.some((id) => !stores.some((store) => store.id === id)) && (
        <Button type="button" size="sm" variant="outline" onClick={onClear}>
          Clear store filters
        </Button>
      )}
      {(status === "idle" || status === "loading") && (
        <p className="muted" role="status">
          {stores.length > 0 ? "Refreshing stores…" : "Loading stores…"}
        </p>
      )}
      {status === "failed" && (
        <>
          <p className="error" role="alert">
            {error}
            {stores.length > 0 && " Showing the last loaded store list."}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void onRetry()}>
            Retry loading stores
          </Button>
        </>
      )}
      {status === "succeeded" && stores.length === 0 && (
        <p className="muted">No stores in the catalog.</p>
      )}
    </div>
  );
};
