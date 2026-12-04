import { Plus } from "lucide-react";
import { Button } from "@/components/common/button";
import type { Deal, Store } from "@/lib/deals.functions";
import { DealRow } from "./deal-row";
type ResultsPanelProps = {
  filtered: Deal[];
  totalCount: number | undefined;
  error: string | undefined;
  submitted: boolean;
  isFetching: boolean;
  isSuccess: boolean;
  selected: Set<string>;
  inList: Set<string>;
  storeById: Map<string, Store>;
  addSelected: () => void;
  toggleDeal: (id: string) => void;
};
export const ResultsPanel = ({
  filtered,
  totalCount,
  error,
  submitted,
  isFetching,
  isSuccess,
  selected,
  inList,
  storeById,
  addSelected,
  toggleDeal,
}: ResultsPanelProps) => (
  <div className="glass panel">
    <div className="results__head">
      <div className="panel__label">
        // results {totalCount !== undefined ? `[${filtered.length}/${totalCount}]` : ""}
      </div>
      <Button className="btn-neon" disabled={selected.size === 0} onClick={addSelected}>
        <Plus /> Add {selected.size || ""} to wishlist
      </Button>
    </div>

    {!submitted && <p className="muted">&gt; awaiting input_</p>}
    {isFetching && <p className="muted blink">&gt; scanning stores...</p>}
    {error && <p className="error">&gt; {error}</p>}
    {isSuccess && !isFetching && filtered.length === 0 && !error && (
      <p className="muted">&gt; no matches. loosen your filters.</p>
    )}

    <ul className="results">
      {filtered.map((deal) => (
        <DealRow
          key={deal.dealID}
          deal={deal}
          store={storeById.get(deal.storeID)}
          selected={selected.has(deal.dealID)}
          owned={inList.has(deal.dealID)}
          onToggle={toggleDeal}
        />
      ))}
    </ul>
  </div>
);
