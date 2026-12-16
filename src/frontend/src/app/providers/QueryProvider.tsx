import type { PropsWithChildren } from "react";
import { MutationCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isTreeSuspended } from "../../lib/api/client";

const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => !isTreeSuspended(error) && failureCount < 3,
    },
  },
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
