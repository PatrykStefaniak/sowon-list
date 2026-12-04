import { Target } from "lucide-react";
import { Input } from "@/components/common/input";
import { parseOptionalNumber } from "@/lib/utils";
import type { WishItem } from "@/lib/wishlist";
export type WishlistTargetsProps = {
  item: WishItem;
  onUpdate: (id: string, patch: Partial<WishItem>) => void;
};
export const WishlistTargets = ({ item, onUpdate }: WishlistTargetsProps) => (
  <div className="wish__targets">
    <Target size={12} />
    <Input
      type="number"
      placeholder="max $"
      aria-label="Target price"
      defaultValue={item.targetPrice ?? ""}
      onChange={(e) => {
        onUpdate(item.dealID, { targetPrice: parseOptionalNumber(e.target.value) });
      }}
    />
    <Input
      type="number"
      placeholder="min %"
      aria-label="Target discount"
      defaultValue={item.targetDiscount ?? ""}
      onChange={(e) => {
        onUpdate(item.dealID, { targetDiscount: parseOptionalNumber(e.target.value) });
      }}
    />
  </div>
);
