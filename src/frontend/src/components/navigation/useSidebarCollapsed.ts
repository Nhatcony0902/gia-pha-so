import { useEffect, useState } from "react";

const STORAGE_KEY = "gia-pha-so.sidebar.collapsed";

/** Trạng thái thu gọn của sidebar trên desktop, giữ qua các lần tải trang. */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // localStorage bị chặn (chế độ riêng tư): chỉ giữ trong phiên hiện tại.
    }
  }, [collapsed]);
  return [collapsed, setCollapsed] as const;
}
