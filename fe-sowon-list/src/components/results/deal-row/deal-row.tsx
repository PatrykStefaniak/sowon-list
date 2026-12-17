import { Checkbox } from "@/components/common/checkbox/checkbox";
import { ExternalLink, Gamepad2 } from "lucide-react";
import { formatPrice } from "@/lib/wishlist";
import type { Deal } from "@/lib/deals-api";
import "./deal-row.scss";

type DealRowProps = {
  deal: Deal;
  selected: boolean;
  owned: boolean;
  storeName: string;
  onToggle: () => void;
};
export const DealRow = ({ deal, storeName, selected, owned, onToggle }: DealRowProps) => (
  <li className={`deal ${selected ? "deal--selected" : ""}`}>
    <Checkbox
      className="neon-check"
      checked={selected || owned}
      disabled={owned}
      onCheckedChange={onToggle}
      aria-label={`Select ${deal.title}`}
      aria-description={`${storeName}, ${deal.region}, ${formatPrice(deal.salePrice, deal.currency)}`}
    />
    {deal.thumb ? (
      <img className="deal__thumb" src={deal.thumb} alt="" loading="lazy" />
    ) : (
      <span className="deal__thumb deal__placeholder" aria-hidden>
        <Gamepad2 size={20} />
      </span>
    )}
    <div className="deal__info">
      <div className="deal__title">{deal.title}</div>
      <div className="deal__meta">
        <a
          href={deal.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${deal.title} at ${storeName} (${deal.region})`}
        >
          {storeName} <ExternalLink size={12} aria-hidden />
        </a>
        <span>{deal.region}</span>
        {deal.rating && <span>{deal.rating}</span>}
        {owned && <span className="tag">in wishlist</span>}
      </div>
    </div>
    <div className="deal__price">
      {deal.savings > 0 && <span className="discount">-{deal.savings}%</span>}
      {deal.savings > 0 && <s>{formatPrice(deal.normalPrice, deal.currency)}</s>}
      <strong>{formatPrice(deal.salePrice, deal.currency)}</strong>
    </div>
  </li>
);
