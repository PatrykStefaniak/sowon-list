import { Button } from "@/components/common/button/button";
import { useStoreDraft } from "@/hooks/use-store-draft";
import "./store-catalog-renderer.scss";

type StoreCatalogRendererProps = {
  stores: ReadonlyArray<{ id: string; name: string }>;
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
