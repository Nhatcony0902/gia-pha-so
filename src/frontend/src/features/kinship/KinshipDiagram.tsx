import {
  KINSHIP_CATALOG,
  capitalize,
  kinshipTerm,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { KINSHIP_DIAGRAM, type DiagramCard } from "./diagram";

function TermCard({
  termKey,
  overrides,
  selected,
  onSelect,
}: {
  termKey: KinshipKey;
  overrides: KinshipOverrides;
  selected: boolean;
  onSelect: (key: KinshipKey) => void;
}) {
  const changed = overrides[termKey] !== undefined;
  const term = capitalize(kinshipTerm(overrides, termKey));
  const { description } = KINSHIP_CATALOG[termKey];
  return (
    <button
      type="button"
      onClick={() => onSelect(termKey)}
      aria-pressed={selected}
      aria-label={`${description}: ${term}`}
      title={description}
      className={`grid w-30 cursor-pointer gap-0.5 rounded-lg border px-2 py-1.5 text-center transition-colors focus-visible:outline-2 focus-visible:outline-focus ${selected ? "border-accent-deep bg-[#fff4e0] ring-2 ring-accent/60" : changed ? "border-[#d9b674] bg-[#fffaf0] hover:bg-[#fff4e0]" : "border-border-default bg-white hover:bg-surface-hover"}`}
    >
      <strong className="truncate text-sm text-ink">{term}</strong>
      <small className="line-clamp-2 text-[0.66rem] leading-tight text-ink-subtle">{description}</small>
    </button>
  );
}

function Card({
  card,
  overrides,
  selectedKey,
  onSelect,
}: {
  card: DiagramCard;
  overrides: KinshipOverrides;
  selectedKey: KinshipKey | null;
  onSelect: (key: KinshipKey) => void;
}) {
  const main =
    card.key === "ME" ? (
      <span className="grid w-30 place-items-center rounded-lg border-2 border-[#c8913f] bg-[#c8913f] px-2 py-2.5 text-sm font-bold text-white">
        Tôi
      </span>
    ) : (
      <TermCard
        termKey={card.key}
        overrides={overrides}
        selected={selectedKey === card.key}
        onSelect={onSelect}
      />
    );
  if (!card.partners?.length) return main;
  return (
    <div className="flex items-stretch gap-1 rounded-xl bg-[#eef3f0] p-1">
      {main}
      {card.partners.map((partner) => (
        <span key={partner} className="flex items-stretch gap-1">
          <span aria-hidden className="self-center text-xs text-[#a96f25]">
            ♥
          </span>
          <TermCard
            termKey={partner}
            overrides={overrides}
            selected={selectedKey === partner}
            onSelect={onSelect}
          />
        </span>
      ))}
    </div>
  );
}

/** Sơ đồ mẫu theo đời. Bấm một ô để sửa từ của quan hệ đó. Ô viền vàng là từ đã đổi so với chuẩn. */
export function KinshipDiagram({
  overrides,
  selectedKey,
  onSelect,
}: {
  overrides: KinshipOverrides;
  selectedKey: KinshipKey | null;
  onSelect: (key: KinshipKey) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-border-default bg-[#f7faf8]">
      <ol className="m-0 grid min-w-[44rem] list-none gap-0 p-0">
        {KINSHIP_DIAGRAM.map((row) => (
          <li
            key={row.title}
            className={`grid grid-cols-[6.5rem_minmax(0,1fr)] border-b border-border-default last:border-b-0 ${row.title === "Đời mình" ? "bg-[#fff9ef]" : ""}`}
          >
            <div className="border-r border-border-default px-3 py-3 text-xs font-bold tracking-[0.04em] text-ink-label">
              {row.title}
            </div>
            <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-3 px-3 py-3">
              {row.groups.map((group) => (
                <section key={group.title} className="grid justify-items-center gap-1.5">
                  <h4 className="m-0 text-[0.68rem] font-bold tracking-[0.06em] text-ink-subtle uppercase">
                    {group.title}
                  </h4>
                  <div className="flex flex-wrap justify-center gap-2">
                    {group.cards.map((card) => (
                      <Card
                        key={card.key}
                        card={card}
                        overrides={overrides}
                        selectedKey={selectedKey}
                        onSelect={onSelect}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
