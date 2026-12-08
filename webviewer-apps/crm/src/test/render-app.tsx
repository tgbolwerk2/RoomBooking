import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import type { NavigateOptions, RegisteredRouter } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { vi } from "vitest";

import { queryClient } from "@/data/query-client";
import { installNativeCommands } from "@/lib/native-commands";
import { ThemeProvider } from "@/lib/theme";
import { createAppRouter } from "@/router";

/**
 * Render the whole app, as main.tsx does, then open `path`. Routes use memory
 * history, so the path is navigated to rather than put in the URL. The app's
 * QueryClient and collections are module singletons, as in main.tsx; the
 * test setup resets them after every test.
 */
export const renderApp = async <TTo extends string = "/">(
  path?: NavigateOptions<RegisteredRouter, string, TTo>
) => {
  // The router logs its initial route; keep test output quiet.
  vi.spyOn(console, "log").mockReturnValue();
  installNativeCommands();
  const router = await createAppRouter(queryClient);
  if (path) {
    await router.navigate(path);
  }
  const view = render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>
  );
  return { queryClient, router, ...view };
};
