import type { Store } from "@/lib/deals.functions";
type StoreSelectorProps = { stores: Store[]; picked: string[]; toggleStore: (id: string) => void };
export const StoreSelector = ({ stores, picked, toggleStore }: StoreSelectorProps) => (
  <>
    {" "}
    <div className="panel__label">// stores ({picked.length || "all"})</div>
    <div className="stores">
      {stores.map((s) => (
        <button
          type="button"
          key={s.id}
          className={`chip ${picked.includes(s.id) ? "chip--on" : ""}`}
          onClick={() => toggleStore(s.id)}
          aria-pressed={picked.includes(s.id)}
        >
          <img src={s.icon} alt="" width={14} height={14} loading="lazy" />
          {s.name}
        </button>
      ))}
    </div>
  </>
);
