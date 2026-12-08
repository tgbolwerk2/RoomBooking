import { QueryClient } from "@tanstack/react-query";

/**
 * The one QueryClient the app runs on. TanStack DB's collections are built on
 * it at module scope, so it is a module singleton too; the tests reset it
 * between cases (see `resetDataLayer`).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    // FileMaker answers locally; one retry covers a busy file without making a
    // real failure wait.
    queries: { retry: 1, staleTime: 15_000 },
  },
});
