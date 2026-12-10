import {
  KINSHIP_CATALOG,
  capitalize,
  defaultKinshipTerm,
  kinshipTerm,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { KINSHIP_DIAGRAM, type DiagramCard } from "./diagram";
import { TermInput } from "./TermInput";

const cardClass = "grid w-34 content-start gap-0.5 rounded-lg border px-1.5 py-1.5 text-center";
/** Ô của chính mình nổi bật bằng viền và nền vàng nhạt, như thẻ "tôi" trên cây gia phả. */
const toneClass = (key: KinshipKey) =>
  key === "SELF" ? "border-[#c8913f] bg-[#fff4e0]" : "border-border-control bg-surface";

type EditProps = {
  overrides: KinshipOverrides;
  readOnly: boolean;
  onChange: (key: KinshipKey, value: string | null) => void;
};

/** Một ô trên sơ đồ. Bộ tự tạo: ô chứa sẵn từ đang dùng, sửa thẳng trong ô. */
function TermCard({ termKey, overrides, readOnly, onChange }: EditProps & { termKey: KinshipKey }) {
  const { description } = KINSHIP_CATALOG[termKey];
  const caption = <small className="text-[0.66rem] leading-tight break-words text-ink-subtle">{description}</small>;
  if (readOnly)
    return (
      <div className={`${cardClass} ${toneClass(termKey)}`}>
        <strong className="truncate text-sm text-ink">{capitalize(kinshipTerm(overrides, termKey))}</strong>
        {caption}
      </div>
    );
  return (
    <label
      className={`${cardClass} ${toneClass(termKey)} cursor-text transition-colors hover:bg-surface-hover focus-within:border-focus`}
    >
      <TermInput
        className="w-full min-w-0 border-0 bg-transparent p-0 text-center text-sm font-bold text-ink outline-none"
        value={overrides[termKey]}
        fallback={defaultKinshipTerm(termKey)}
        capitalized
        aria-label={description}
        onChange={(value) => onChange(termKey, value)}
      />
      {caption}
    </label>
  );
}

function Card({ card, ...props }: EditProps & { card: DiagramCard }) {
  const main = <TermCard termKey={card.key} {...props} />;
  if (!card.partners?.length) return main;
  return (
    <div className="flex items-stretch gap-1 rounded-xl bg-neutral-150 p-1">
      {main}
      {card.partners.map((partner) => (
        <TermCard key={partner} termKey={partner} {...props} />
      ))}
    </div>
  );
}

/** Sơ đồ mẫu theo đời. Bộ tự tạo sửa được từ gọi ngay trong từng ô. */
export function KinshipDiagram(props: EditProps) {
  return (
    <div className="overflow-x-auto rounded-card border border-border-default bg-neutral-25">
      <ol className="m-0 grid min-w-[44rem] list-none gap-0 p-0">
        {KINSHIP_DIAGRAM.map((row) => (
          <li
            key={row.title}
            className="grid grid-cols-[6.5rem_minmax(0,1fr)] border-b border-border-default last:border-b-0"
          >
            <div className="border-r border-border-default px-3 py-3 text-xs font-bold tracking-[0.04em] text-ink-label">
              {row.title}
            </div>
            <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-3 px-3 py-3">
              {row.groups.map((group) => (
                <section key={group.title} className="grid justify-items-center gap-1.5">
                  <h4 className="m-0 text-xs font-bold text-ink-subtle">{group.title}</h4>
                  <div className="flex flex-wrap justify-center gap-2">
                    {group.cards.map((card) => (
                      <Card key={card.key} card={card} {...props} />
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
