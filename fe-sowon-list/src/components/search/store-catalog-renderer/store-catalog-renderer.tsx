import { Button } from "@/components/common/button/button";
import { useStoreDraft } from "@/hooks/use-store-draft";
import "./store-catalog-renderer.scss";

type StoreCatalogRendererProps = {
  stores: ReadonlyArray<{ id: string; name: string; disabled?: boolean }>;
  heading: string;
};

export const StoreCatalogRenderer = ({ stores, heading }: StoreCatalogRendererProps) => {
  const { picked, toggleStore } = useStoreDraft();

  return (
    <ul className="stores" role="list" aria-labelledby={heading}>
      {stores.map((store) => (
        <li key={store.id}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="chip"
            disabled={store.disabled}
            title={store.disabled ? "Not available in this market" : undefined}
            aria-pressed={picked.includes(store.id)}
            onClick={() => toggleStore(store.id)}
          >
            {store.name}
          </Button>
        </li>
      ))}
    </ul>
  );
};
