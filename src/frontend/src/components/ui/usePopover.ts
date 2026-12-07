import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Vị trí cố định cho popover mở từ một nút. Vẽ qua portal nên không bị cắt bởi hộp thoại
 * có thanh cuộn; tự lật lên trên khi bên dưới không đủ chỗ.
 */
export function usePopover(maxHeight = 320, panelWidth?: number) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<React.CSSProperties>({});

  const place = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    const flip = below < Math.min(maxHeight, 220) && above > below;
    // Có bề rộng riêng thì canh mép phải theo nút (nút thường nằm bên phải header).
    const width = panelWidth ? Math.min(panelWidth, window.innerWidth - 16) : rect.width;
    const left = panelWidth ? rect.right - width : rect.left;
    setStyle({
      position: "fixed",
      left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
      width,
      ...(flip
        ? { bottom: window.innerHeight - rect.top + 4, maxHeight: Math.min(maxHeight, above) }
        : { top: rect.bottom + 4, maxHeight: Math.min(maxHeight, below) }),
    });
  }, [maxHeight, panelWidth]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !anchorRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      )
        setOpen(false);
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open, place]);

  return { open, setOpen, anchorRef, panelRef, style };
}
