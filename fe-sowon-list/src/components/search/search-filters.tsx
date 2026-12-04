import { Input } from "@/components/common/input";
import { Slider } from "@/components/common/slider";
export type SearchFiltersProps = {
  maxPrice: string;
  minDiscount: number;
  setMaxPrice: (value: string) => void;
  setMinDiscount: (value: number) => void;
};
export const SearchFilters = ({
  maxPrice,
  minDiscount,
  setMaxPrice,
  setMinDiscount,
}: SearchFiltersProps) => (
  <div className="filters">
    <label className="filters__item">
      <span className="panel__label">// max price ($)</span>
      <Input
        type="number"
        min={0}
        step="0.01"
        placeholder="any"
        value={maxPrice}
        onChange={(e) => setMaxPrice(e.target.value)}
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
        onValueChange={(v) => setMinDiscount(v[0] ?? 0)}
      />
    </div>
  </div>
);
