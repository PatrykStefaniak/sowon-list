import { Checkbox } from "@/components/common/checkbox/checkbox";
import type { Deal } from "@/lib/deals-api";
import "./deal-row.scss";

type DealRowProps = {
  deal: Deal;
  selected: boolean;
  owned: boolean;
  onToggle: (id: string) => void;
};
export const DealRow = ({ deal, selected, owned, onToggle }: DealRowProps) => (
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
      {(deal.rating || owned) && (
        <div className="deal__meta">
          {deal.rating && <span>{deal.rating}</span>}
          {owned && <span className="tag">in wishlist</span>}
        </div>
      )}
    </div>
    <div className="deal__price">
      {deal.savings > 0 && <span className="discount">-{deal.savings}%</span>}
      {deal.savings > 0 && <s>${deal.normalPrice.toFixed(2)}</s>}
      <strong>${deal.salePrice.toFixed(2)}</strong>
    </div>
  </li>
);
