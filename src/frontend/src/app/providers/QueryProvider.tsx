import type { PropsWithChildren } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isTreeSuspended } from "../../lib/api/client";

const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Giữ mặc định (thử lại 3 lần), trừ gia phả đang bị khóa: thử lại không đổi được kết quả,
      // chỉ làm người dùng chờ vài giây mới thấy thông báo.
      retry: (failureCount, error) => !isTreeSuspended(error) && failureCount < 3,
    },
  },
  // Mọi thay đổi gia phả đều ghi lịch sử: ghi xong thì tải lại lịch sử đang mở (nếu có).
  mutationCache: new MutationCache({
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tree-changes"] });
    },
  }),
});

export function QueryProvider({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
