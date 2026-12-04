import type { SubmitEvent } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import type { Store } from "@/lib/deals.functions";
import { StoreSelector } from "./store-selector";
import { SearchFilters, type SearchFiltersProps } from "./search-filters";
type SearchPanelProps = SearchFiltersProps & {
  title: string;
  setTitle: (value: string) => void;
  stores: Store[];
  picked: string[];
  toggleStore: (id: string) => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
};
export const SearchPanel = ({
  title,
  setTitle,
  stores,
  picked,
  toggleStore,
  onSubmit,
  maxPrice,
  minDiscount,
  setMaxPrice,
  setMinDiscount,
}: SearchPanelProps) => (
  <form className="glass panel" onSubmit={onSubmit}>
    <div className="panel__label">// search</div>
    <div className="search-row">
      <span className="search-row__prompt">$</span>
      <Input
        className="search-row__input"
        placeholder="game title..."
        aria-label="Game title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Button type="submit" className="btn-neon" disabled={!title.trim()}>
        <Search /> Run search
      </Button>
    </div>

    <StoreSelector stores={stores} picked={picked} toggleStore={toggleStore} />

    <SearchFilters
      maxPrice={maxPrice}
      minDiscount={minDiscount}
      setMaxPrice={setMaxPrice}
      setMinDiscount={setMinDiscount}
    />
  </form>
);
