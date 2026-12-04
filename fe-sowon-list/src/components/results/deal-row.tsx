import { Checkbox } from "@/components/common/checkbox";
import type { Deal, Store } from "@/lib/deals.functions";
type DealRowProps = {
  deal: Deal;
  store: Store | undefined;
  selected: boolean;
  owned: boolean;
  onToggle: (id: string) => void;
};
export const DealRow = ({ deal, store, selected, owned, onToggle }: DealRowProps) => (
  <li className={`deal ${selected ? "deal--selected" : ""}`}>
    <Checkbox
      className="neon-check"
      checked={selected || owned}
      disabled={owned}
      onCheckedChange={() => onToggle(deal.dealID)}
      aria-label={`Select ${deal.title}`}
    />
    <img className="deal__thumb" src={deal.thumb} alt="" loading="lazy" />
    <div className="deal__info">
      <div className="deal__title">{deal.title}</div>
      <div className="deal__meta">
        {store && <img src={store.icon} alt="" width={12} height={12} />}
        {store?.name ?? "Store"}
        {deal.rating && <span>· {deal.rating}</span>}
        {owned && <span className="tag">in wishlist</span>}
      </div>
    </div>
    <div className="deal__price">
      {deal.savings > 0 && <span className="discount">-{deal.savings}%</span>}
      {deal.savings > 0 && <s>${deal.normalPrice.toFixed(2)}</s>}
      <strong>${deal.salePrice.toFixed(2)}</strong>
    </div>
  </li>
);
