import { KINSHIP_RULE_NAME_MAX_LENGTH } from "@family-tree/shared-types/kinship";
import { CircleCheck, Copy, Pencil, Trash2 } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import { RowMenu, type RowMenuItem } from "../../components/ui/RowMenu";

export type KinshipSetItem = {
  id: string;
  name: string;
  /** Dòng phụ: mô tả bộ có sẵn hoặc thời gian tạo bộ tự tạo. */
  subtitle: string;
  selected: boolean;
  /** Bộ đang áp dụng cho tài khoản: hiện nhãn "Đang dùng" dưới dòng phụ. */
  inUse: boolean;
  /** Bộ tự tạo: đổi tên và xóa được. */
  editable: boolean;
};

type ListActions = {
  canCopy: boolean;
  copyDisabledReason?: string;
  busy: boolean;
  onSelect: (id: string) => void;
  onApply: (id: string) => void;
  onCopy: (id: string) => void;
  /** Trả về true khi đổi tên thành công để đóng ô sửa. */
  onRename?: (id: string, name: string) => Promise<boolean>;
  onDelete?: (id: string) => void;
};

/** Danh sách bộ xưng hô, cùng kiểu danh sách cuộc trò chuyện của trang Hỏi đáp AI. */
export function KinshipSetList({ items, ...actions }: ListActions & { items: KinshipSetItem[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {items.map((item) =>
        editingId === item.id && actions.onRename ? (
          <RenameRow
            key={item.id}
            initial={item.name}
            selected={item.selected}
            onSave={(name) => actions.onRename!(item.id, name)}
            onClose={() => setEditingId(null)}
          />
        ) : (
          <SetRow key={item.id} item={item} {...actions} onStartRename={() => setEditingId(item.id)} />
        ),
      )}
    </ul>
  );
}

function SetRow({
  item,
  canCopy,
  copyDisabledReason,
  busy,
  onSelect,
  onApply,
  onCopy,
  onDelete,
  onStartRename,
}: ListActions & { item: KinshipSetItem; onStartRename: () => void }) {
  const menu: RowMenuItem[] = [
    ...(!item.inUse
      ? [{ Icon: CircleCheck, label: "Áp dụng", onClick: () => onApply(item.id), disabled: busy }]
      : []),
    ...(item.editable ? [{ Icon: Pencil, label: "Đổi tên", onClick: onStartRename }] : []),
    {
      Icon: Copy,
      label: "Tạo bản sao",
      onClick: () => onCopy(item.id),
      disabled: !canCopy || busy,
      title: canCopy ? undefined : copyDisabledReason,
    },
    ...(item.editable && onDelete
      ? [{ Icon: Trash2, label: "Xóa", onClick: () => onDelete(item.id), disabled: busy, danger: true }]
      : []),
  ];

  return (
    <li
      className={`group relative flex min-w-0 items-center gap-0.5 rounded-lg pr-1 ${item.selected ? "bg-[#f6ead3]" : "hover:bg-surface-hover"}`}
    >
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        aria-current={item.selected ? "true" : undefined}
        title={item.name}
        className="grid min-w-0 flex-1 cursor-pointer gap-0.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left"
      >
        <span className={`truncate text-sm text-ink ${item.selected ? "font-bold" : "font-semibold"}`}>
          {item.name}
        </span>
        <span className="truncate text-xs text-ink-subtle">{item.subtitle}</span>
        {item.inUse && (
          <span className="mt-0.5 w-fit rounded-full bg-[#dcefe3] px-1.5 py-px text-[0.66rem] font-bold text-[#2f6b4b]">
            Đang dùng
          </span>
        )}
      </button>
      <RowMenu label={`Tùy chọn cho “${item.name}”`} items={menu} />
    </li>
  );
}

/**
 * Đổi tên ngay tại dòng: nền theo dòng, rời ô hoặc nhấn Enter là tự lưu, Esc để thôi.
 * Tên để trống hoặc không đổi thì đóng ô, không gửi gì.
 */
function RenameRow({
  initial,
  selected,
  onSave,
  onClose,
}: {
  initial: string;
  selected: boolean;
  onSave: (name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [name, setName] = useState(initial);
  // Enter rồi blur cùng gọi lưu: chỉ lưu một lần.
  const done = useRef(false);

  const save = async () => {
    if (done.current) return;
    done.current = true;
    const value = name.trim();
    if (!value || value === initial) return onClose();
    if (await onSave(value)) onClose();
    else done.current = false;
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void save();
    } else if (event.key === "Escape") {
      done.current = true;
      onClose();
    }
  };

  return (
    <li className={`flex min-w-0 items-center rounded-lg ${selected ? "bg-[#f6ead3]" : "bg-surface-hover"}`}>
      <input
        autoFocus
        value={name}
        maxLength={KINSHIP_RULE_NAME_MAX_LENGTH}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={onKey}
        onBlur={() => void save()}
        aria-label="Tên bộ xưng hô"
        className="min-w-0 flex-1 border-0 bg-transparent px-2.5 py-2 text-sm font-semibold text-ink outline-none"
      />
    </li>
  );
}
