import { useState } from "react";
import { Trash2, ExternalLink } from "lucide-react";
import { meetsTarget, wishlistWriteMessage } from "@/lib/wishlist";
import {
  WishlistTargets,
  type WishlistTargetsProps,
} from "@/components/wishlist/wishlist-targets/wishlist-targets";
import "./wishlist-item.scss";

type WishlistItemProps = WishlistTargetsProps & {
  onRemove: () => Promise<boolean>;
};
export const WishlistItem = ({ item, disabled, onRemove, onUpdate }: WishlistItemProps) => {
  const [removeError, setRemoveError] = useState<string>();
  const hit = meetsTarget(item);
  const { currency, currentPrice } = item;
  const price =
    currentPrice === null
      ? "Price unknown"
      : new Intl.NumberFormat(undefined, { style: "currency", currency }).format(currentPrice);

  const remove = async () => {
    setRemoveError(undefined);
    try {
      await onRemove();
    } catch (error) {
      setRemoveError(wishlistWriteMessage(error, "Could not remove this listing. Try again."));
    }
  };
  return (
    <li className={`wish ${hit ? "wish--hit" : ""}`}>
      <div className="wish__top">
        <div className="wish__title">{item.title}</div>
        <button
          type="button"
          className="icon-btn"
          aria-label={`Remove ${item.title}`}
          disabled={disabled}
          onClick={() => void remove()}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="deal__meta">
        <span>{item.storeName}</span>
        <span>{price}</span>
        {!item.isAvailable && <span>Unavailable</span>}
        <a href={item.url} target="_blank" rel="noreferrer" aria-label="Open in store">
          <ExternalLink size={12} />
        </a>
      </div>
      <WishlistTargets item={item} disabled={disabled} onUpdate={onUpdate} />
      {removeError && (
        <p className="error" role="alert">
          {removeError}
        </p>
      )}
      {hit && <div className="wish__hit">&gt; TARGET HIT</div>}
    </li>
  );
};
