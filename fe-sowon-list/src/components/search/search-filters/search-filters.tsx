import { Input } from "@/components/common/input/input";
import { Slider } from "@/components/common/slider/slider";
import { homeRoute } from "@/features/wishlist/home-search";
import "./search-filters.scss";

export const SearchFilters = ({ currency }: { currency: string | undefined }) => {
  const { maxPrice, minDiscount = 0 } = homeRoute.useSearch();
  const navigate = homeRoute.useNavigate();

  return (
    <div className="filters">
      <label className="filters__item">
        <span className="panel__label">
          // max price {currency && <span className="uppercase">({currency})</span>}
        </span>
        <Input
          type="number"
          min={0}
          step="0.01"
          placeholder="any"
          value={maxPrice ?? ""}
          onChange={({ currentTarget }) => {
            if (currentTarget.validity.badInput) return;
            const value = currentTarget.valueAsNumber;
            if (currentTarget.value !== "" && (!Number.isFinite(value) || value < 0)) return;

            void navigate({
              search: (previous) => ({
                ...previous,
                maxPrice: Number.isFinite(value) ? value : undefined,
              }),
              replace: true,
              resetScroll: false,
            });
          }}
        />
      </label>
      <div className="filters__item">
        <span className="panel__label">// min discount: {minDiscount}%</span>
        <Slider
          className="neon-slider"
          value={[minDiscount]}
          max={95}
          step={5}
          aria-label="Minimum discount"
          onValueChange={([value]) => {
            void navigate({
              search: (previous) => ({ ...previous, minDiscount: value || undefined }),
              replace: true,
              resetScroll: false,
            });
          }}
        />
      </div>
    </div>
  );
};
