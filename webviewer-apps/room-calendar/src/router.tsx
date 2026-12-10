import { fmFetch } from "@adk/fmdapi";
import type { QueryClient } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import { z } from "zod/v4";

import App from "./app";
import { QueryDemoPage } from "./routes/query-demo";

const RootLayout = () => (
  <div className="bg-background text-foreground min-h-screen">
    <Outlet />
  </div>
);

// INITIAL PROPS PATTERN
// Use this for values the app must know before the first route renders, such
// as initialRoute or WebDirect-specific flags. Prefer a FileMaker script with
// native FileMaker calculations over browser sniffing in JavaScript.
const initialPropsSchema = z.object({
  initialRoute: z.string().optional(),
  isWebDirect: z.boolean().optional(),
});
const getInitialPropsScriptName = "";

interface RouterContext {
  queryClient: QueryClient;
  initialProps?: z.infer<typeof initialPropsSchema>;
}

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

const indexRoute = createRoute({
  component: App,
  getParentRoute: () => rootRoute,
  path: "/",
});

// Registered but unlinked: the example route stays reachable for anyone reading
// or testing it (`initialRoute: "/query"`, or navigate({ to: "/query" })) without
// appearing in the app.
const queryDemoRoute = createRoute({
  component: QueryDemoPage,
  getParentRoute: () => rootRoute,
  path: "/query",
});

const routeTree = rootRoute.addChildren([indexRoute, queryDemoRoute]);

const isFileMakerUnavailableError = (error: unknown) =>
  error instanceof Error &&
  error.message.includes("'window.FileMaker' was not available");

const getInitialProps = async () => {
  if (!getInitialPropsScriptName) {
    return;
  }

  console.log("[router:init] fetching initial props");
  try {
    const result = await fmFetch(getInitialPropsScriptName, {});
    const parsedInitialProps = initialPropsSchema.safeParse(result);
    if (!parsedInitialProps.success) {
      console.error("[router:init] invalid initial props", {
        error: parsedInitialProps.error,
        result,
      });
      throw parsedInitialProps.error;
    }
    return parsedInitialProps.data;
  } catch (error) {
    if (isFileMakerUnavailableError(error)) {
      console.warn(
        "[router:init] FileMaker bridge unavailable; continuing without initial props"
      );
      return;
    }
    throw error;
  }
};

export const createAppRouter = async (queryClient: QueryClient) => {
  const initialProps = await getInitialProps();

  const initialRoute = initialProps?.initialRoute ?? "/";
  console.log("[router:init] initial route", { initialRoute });

  return createRouter({
    context: { initialProps, queryClient },
    // WebDirect loads the web viewer from a blob: URL, whose pathname is a
    // full http:// address. Hash and browser history build links from that
    // pathname, so TanStack treats every link as external and the click
    // becomes a page load that 404s. Memory history never reads the URL.
    history: createMemoryHistory({ initialEntries: [initialRoute] }),
    routeTree,
  });
};

declare module "@tanstack/react-router" {
  interface Register {
    router: Awaited<ReturnType<typeof createAppRouter>>;
  }
}
