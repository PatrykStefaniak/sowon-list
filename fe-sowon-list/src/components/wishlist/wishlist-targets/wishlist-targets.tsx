import { useId, useState, type SubmitEvent } from "react";
import { Target } from "lucide-react";
import { Button } from "@/components/common/button/button";
import { Input } from "@/components/common/input/input";
import { formatPrice, parseWishlistTarget, wishlistWriteMessage } from "@/lib/wishlist";
import { WishlistRequestError, type WishlistItem } from "@/lib/wishlist-api";
import "./wishlist-targets.scss";

export type WishlistTargetsProps = {
  item: WishlistItem;
  disabled: boolean;
  onUpdate: (targetPrice: number | null) => Promise<boolean>;
};

export const WishlistTargets = ({ item, disabled, onUpdate }: WishlistTargetsProps) => {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState<string>();
  const errorId = useId();
  const saved = item.targetPrice === null ? "" : String(item.targetPrice);
  const value = draft ?? saved;

  const save = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) return;
    const target = parseWishlistTarget(value);
    if (target === undefined) {
      setError("Enter an amount from 0 to 99,999,999.99 with at most two decimal places.");
      return;
    }
    setError(undefined);
    if (target === item.targetPrice) {
      setDraft(undefined);
      return;
    }
    try {
      if (await onUpdate(target)) setDraft(undefined);
    } catch (failure) {
      const message =
        failure instanceof WishlistRequestError && failure.status === 404
          ? "This listing is no longer saved."
          : wishlistWriteMessage(failure, "Could not save your target price. Try again.");
      setError(message);
    }
  };

  return (
    <>
      <form className="wish__targets" onSubmit={(event) => void save(event)}>
        <Target size={12} aria-hidden="true" />
        <Input
          type="text"
          inputMode="decimal"
          placeholder="Target"
          aria-description={`Amount in ${item.currency} for ${item.storeName}, ${item.region}`}
          aria-label="Target price"
          aria-describedby={error ? errorId : undefined}
          value={value}
          disabled={disabled}
          onChange={({ currentTarget }) => {
            setDraft(currentTarget.value);
            setError(undefined);
          }}
        />
        <span className="wish__currency">{item.currency}</span>
        <Button type="submit" size="sm" variant="outline" disabled={disabled || value === saved}>
          Save target
        </Button>
      </form>
      {item.targetPrice !== null && (
        <span className="deal__meta">Target: {formatPrice(item.targetPrice, item.currency)}</span>
      )}
      {error && (
        <p className="error" role="alert" id={errorId}>
          {error}
        </p>
      )}
    </>
  );
};
