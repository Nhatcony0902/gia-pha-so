import type { GeoPoint } from "@family-tree/shared-types";
import { Crosshair, LoaderCircle, MapPin, Search, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { compactSecondaryButtonClass, formInputClass } from "../../lib/ui-classes";
import {
  formatPoint,
  reversePlace,
  roundPoint,
  searchPlaces,
  suggestPlaces,
  type PlaceResult,
} from "./geo";
import { LocationMap } from "./LocationMap";

/** Chờ người dùng ngừng gõ một chút rồi mới gợi ý, để không gửi yêu cầu theo từng phím. */
const SUGGEST_DELAY_MS = 350;
const SUGGEST_MIN_LENGTH = 3;
/** Chờ ghim đứng yên một chút rồi mới tra địa chỉ, bấm liên tiếp chỉ tra lần cuối. */
const REVERSE_DELAY_MS = 500;

/**
 * Chọn vị trí trên bản đồ: gõ địa chỉ là hiện gợi ý ngay (Enter để tìm kỹ hơn), bấm vào bản
 * đồ, kéo ghim, hoặc dùng vị trí hiện tại của thiết bị. Mỗi lần ghim đổi chỗ thì báo địa chỉ
 * dạng chữ của ghim qua `onAddressSuggest` (chọn gợi ý thì lấy luôn tên gợi ý, bấm hoặc kéo
 * ghim thì tra ngược), để ô địa chỉ của trang chứa luôn khớp với ghim.
 */
export function LocationPicker({
  value,
  onChange,
  initialQuery = "",
  onAddressSuggest,
  mapClassName = "h-60",
  mapLabel,
  placeholder = "Gõ địa chỉ để tìm, ví dụ: Đình làng An Phú, Nam Định",
  onQueryChange,
  presets,
  presetsTitle = "Gợi ý",
  maxLength = 300,
}: {
  value: GeoPoint | null;
  onChange: (value: GeoPoint | null) => void;
  /** Gợi ý sẵn trong ô tìm (thường là địa chỉ đã nhập). Không tự tìm khi mới mở. */
  initialQuery?: string;
  onAddressSuggest?: (address: string) => void;
  mapClassName?: string;
  mapLabel?: string;
  placeholder?: string;
  /**
   * Báo mỗi lần chữ trong ô đổi (gõ, xóa, chọn gợi ý, tra ngược từ ghim). Có prop này thì ô tìm
   * cũng là ô địa chỉ của trang chứa: chữ gõ tay không cần chọn gợi ý vẫn được giữ.
   */
  onQueryChange?: (text: string) => void;
  /** Địa điểm hay dùng (ví dụ địa điểm của dòng họ), hiện khi bấm vào ô lúc chưa gõ. */
  presets?: Array<{ label: string; description?: string; point: GeoPoint | null }>;
  presetsTitle?: string;
  maxLength?: number;
}) {
  const [query, setQueryState] = useState(initialQuery);
  const setQuery = (text: string) => {
    setQueryState(text);
    onQueryChange?.(text);
  };
  const [presetOpen, setPresetOpen] = useState(false);
  /** Chỉ gợi ý sau khi người dùng đã gõ, không gợi ý theo chữ điền sẵn. */
  const [typed, setTyped] = useState(false);
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  /** Lần tra địa chỉ của ghim đang chờ hoặc đang chạy; ghim đổi tiếp thì hủy lần cũ. */
  const reverseRef = useRef<{ timer: number; controller: AbortController } | null>(null);
  const cancelReverse = () => {
    if (!reverseRef.current) return;
    window.clearTimeout(reverseRef.current.timer);
    reverseRef.current.controller.abort();
    reverseRef.current = null;
    setResolving(false);
  };
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (reverseRef.current) {
        window.clearTimeout(reverseRef.current.timer);
        reverseRef.current.controller.abort();
      }
    },
    [],
  );

  /** Ghim ở điểm người dùng bấm, kéo tới hoặc vị trí hiện tại, rồi tra địa chỉ của điểm đó. */
  const pinAt = (point: GeoPoint) => {
    onChange(point);
    cancelReverse();
    if (!onAddressSuggest) return;
    const controller = new AbortController();
    setResolving(true);
    setError(null);
    const timer = window.setTimeout(async () => {
      try {
        const address = await reversePlace(point, controller.signal);
        if (controller.signal.aborted) return;
        if (address) {
          onAddressSuggest(address);
          setQuery(address);
          setTyped(false);
          setResults(null);
        } else {
          setError("Không tìm thấy địa chỉ của vị trí này, hãy nhập địa chỉ bằng tay.");
        }
      } catch (caught) {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Không tra được địa chỉ");
      } finally {
        if (reverseRef.current?.controller === controller) {
          reverseRef.current = null;
          setResolving(false);
        }
      }
    }, REVERSE_DELAY_MS);
    reverseRef.current = { timer, controller };
  };

  const run = async (
    text: string,
    find: (query: string, signal: AbortSignal) => Promise<PlaceResult[]>,
    explicit: boolean,
  ) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setSearching(true);
    setError(null);
    try {
      const found = await find(text, controller.signal);
      if (controller.signal.aborted) return;
      setResults(found);
      setActive(0);
      setOpen(true);
      if (!found.length && explicit)
        setError("Không tìm thấy địa điểm phù hợp. Thử ghi rõ xã, huyện, tỉnh.");
    } catch (caught) {
      if (controller.signal.aborted) return;
      setResults(null);
      setError(caught instanceof Error ? caught.message : "Không tìm được địa điểm");
    } finally {
      if (abortRef.current === controller) setSearching(false);
    }
  };

  // Gợi ý theo chữ đang gõ.
  useEffect(() => {
    const text = query.trim();
    if (!typed) return;
    if (text.length < SUGGEST_MIN_LENGTH) {
      abortRef.current?.abort();
      setSearching(false);
      setResults(null);
      return;
    }
    const timer = window.setTimeout(() => void run(text, suggestPlaces, false), SUGGEST_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [query, typed]);

  const pick = (result: PlaceResult) => {
    cancelReverse();
    onChange(roundPoint(result.point));
    onAddressSuggest?.(result.label);
    setQuery(result.label);
    setTyped(false);
    setResults(null);
    setOpen(false);
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setError("Trình duyệt không hỗ trợ lấy vị trí hiện tại.");
      return;
    }
    setLocating(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        pinAt(
          roundPoint({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
        );
      },
      () => {
        setLocating(false);
        setError("Không lấy được vị trí hiện tại. Hãy cho phép truy cập vị trí hoặc chọn trên bản đồ.");
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const shown = open && results && results.length > 0 ? results : null;
  const shownPresets = !shown && presetOpen && presets?.length ? presets : null;
  const pickPreset = (preset: NonNullable<typeof presets>[number]) => {
    cancelReverse();
    if (preset.point) onChange(preset.point);
    onAddressSuggest?.(preset.label);
    setQuery(preset.label);
    setTyped(false);
    setResults(null);
    setPresetOpen(false);
  };

  return (
    <div className="grid gap-2.5">
      <div className="relative">
        <label className="relative block">
          <span className="sr-only">Tìm địa điểm</span>
          <Search
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            className={`${formInputClass} pr-9 pl-9`}
            value={query}
            maxLength={maxLength}
            placeholder={placeholder}
            role="combobox"
            aria-expanded={Boolean(shown || shownPresets)}
            aria-autocomplete="list"
            onChange={(event) => {
              setQuery(event.target.value);
              setTyped(true);
              setPresetOpen(false);
            }}
            onFocus={() => {
              if (results?.length) setOpen(true);
              else if (presets?.length) setPresetOpen(true);
            }}
            onBlur={() =>
              window.setTimeout(() => {
                setOpen(false);
                setPresetOpen(false);
              }, 150)
            }
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && shown) {
                event.preventDefault();
                setActive((index) => Math.min(index + 1, shown.length - 1));
              } else if (event.key === "ArrowUp" && shown) {
                event.preventDefault();
                setActive((index) => Math.max(index - 1, 0));
              } else if (event.key === "Enter") {
                // Ô tìm nằm trong form: Enter là chọn gợi ý hoặc tìm kỹ, không gửi form.
                event.preventDefault();
                if (shown?.[active]) pick(shown[active]);
                else if (query.trim()) void run(query.trim(), searchPlaces, true);
              } else if (event.key === "Escape") {
                setOpen(false);
                setPresetOpen(false);
              }
            }}
          />
          <span className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center text-ink-subtle">
            {searching ? (
              <LoaderCircle size={15} className="animate-spin" aria-label="Đang tìm" />
            ) : (
              query && (
                <button
                  type="button"
                  className="grid cursor-pointer place-items-center rounded border-0 bg-transparent p-0.5 text-ink-subtle hover:text-ink"
                  aria-label="Xóa ô tìm"
                  onClick={() => {
                    setQuery("");
                    setResults(null);
                    setError(null);
                  }}
                >
                  <X size={14} />
                </button>
              )
            )}
          </span>
        </label>
        {shown && (
          <ul
            role="listbox"
            className="absolute top-full right-0 left-0 z-30 m-0 mt-1 grid max-h-60 list-none gap-0.5 overflow-y-auto rounded-lg border border-border-default bg-white p-1 shadow-[0_12px_32px_rgba(24,51,46,0.16)]"
          >
            {shown.map((result, index) => (
              <li
                key={`${result.point.latitude},${result.point.longitude},${result.label}`}
                role="option"
                aria-selected={index === active}
              >
                <button
                  type="button"
                  className={`flex w-full cursor-pointer items-start gap-2 rounded-md border-0 px-2 py-1.5 text-left text-sm text-ink ${index === active ? "bg-surface-hover" : "bg-transparent hover:bg-surface-hover"}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(result)}
                >
                  <MapPin size={14} className="mt-0.5 shrink-0 text-accent-deep" />
                  <span className="min-w-0">{result.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shownPresets && (
          <div className="absolute top-full right-0 left-0 z-30 mt-1 grid gap-0.5 rounded-lg border border-border-default bg-white p-1 shadow-[0_12px_32px_rgba(24,51,46,0.16)]">
            <p className="m-0 px-2 pt-1 pb-0.5 text-xs font-bold text-ink-subtle">{presetsTitle}</p>
            {shownPresets.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="flex w-full cursor-pointer items-start gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-sm text-ink hover:bg-surface-hover"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pickPreset(preset)}
              >
                <MapPin size={14} className="mt-0.5 shrink-0 text-accent-deep" />
                <span className="grid min-w-0">
                  <span>{preset.label}</span>
                  {preset.description && (
                    <span className="text-xs text-ink-subtle">{preset.description}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <p className="m-0 text-xs text-[#a33d32]">{error}</p>}
      <LocationMap
        point={value}
        onPick={pinAt}
        className={mapClassName}
        {...(mapLabel ? { label: mapLabel } : {})}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle">
        <span>
          {resolving ? (
            <span className="inline-flex items-center gap-1">
              <LoaderCircle size={12} className="animate-spin" /> Đang tìm địa chỉ của vị trí đã
              ghim…
            </span>
          ) : value ? (
            `Đã ghim: ${formatPoint(value)}. Kéo ghim hoặc bấm chỗ khác để đổi.`
          ) : (
            "Bấm vào bản đồ để ghim vị trí."
          )}
        </span>
        <span className="flex gap-1.5">
          <button
            type="button"
            className={`${compactSecondaryButtonClass} min-h-8 px-2.5 text-xs`}
            disabled={locating}
            onClick={locate}
          >
            {locating ? <LoaderCircle size={14} className="animate-spin" /> : <Crosshair size={14} />}
            Vị trí hiện tại
          </button>
          {value && (
            <button
              type="button"
              className={`${compactSecondaryButtonClass} min-h-8 px-2.5 text-xs text-[#a33d32]`}
              onClick={() => {
                cancelReverse();
                onChange(null);
              }}
            >
              <Trash2 size={14} /> Bỏ ghim
            </button>
          )}
        </span>
      </div>
    </div>
  );
}
