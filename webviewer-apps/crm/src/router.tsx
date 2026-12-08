import { fmFetch } from "@adk/fmdapi";
import type { QueryClient } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { z } from "zod/v4";

import { AppShell } from "./components/app-shell/app-shell";
import { NotFound } from "./components/not-found";
import { contactsCollection, preloadRecords } from "./data/collections";
import { companyActivities, contactActivities } from "./data/live-queries";
import { summaryQueries } from "./data/summaries";
import { activitySearchSchema } from "./features/activities/search";
import { companySearchSchema } from "./features/companies/search";
import { contactSearchSchema } from "./features/contacts/search";
import { dashboardQueries } from "./features/dashboard/api";
import { pipelineSearchSchema } from "./features/deals/search";
import { ActivitiesPage } from "./routes/activities";
import { CompaniesPage } from "./routes/companies";
import { CompanyDetailPage } from "./routes/company-detail";
import { ContactDetailPage } from "./routes/contact-detail";
import { ContactsPage } from "./routes/contacts";
import { DashboardPage } from "./routes/dashboard";
import { PipelinePage } from "./routes/pipeline";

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
  component: AppShell,
  notFoundComponent: NotFound,
});

/**
 * Start a load from a loader without holding navigation for it, and without
 * leaving its failure unhandled. Unlike `prefetchQuery`, which never throws,
 * a collection's or live query's `preload()` rejects when FileMaker does.
 * The page reports that failure itself, from the collection's `lastError` or
 * the live query's error state, so here it only needs catching.
 */
const startLoad = async (load: () => Promise<unknown>) => {
  try {
    await load();
  } catch {
    // Shown by the page; see above.
  }
};

const dashboardRoute = createRoute({
  // Loaders start a page's loads and never hold navigation for them: on a
  // first visit the page shows skeletons while FileMaker answers, and after
  // that the collections and the Query cache answer at once.
  component: DashboardPage,
  getParentRoute: () => rootRoute,
  loader: ({ context }) => {
    void startLoad(preloadRecords);
    void context.queryClient.prefetchQuery(dashboardQueries.page());
  },
  path: "/",
});

const contactsRoute = createRoute({
  component: ContactsPage,
  getParentRoute: () => rootRoute,
  loader: ({ context }) => {
    void startLoad(preloadRecords);
    void context.queryClient.prefetchQuery(summaryQueries.lastContacted());
  },
  path: "/contacts",
  validateSearch: contactSearchSchema,
});

/** Start a contact's activities once the contacts are in memory. */
const preloadContactPage = async (recordId: string) => {
  await preloadRecords();
  const contact = contactsCollection.toArray.find(
    (item) => item.recordId === recordId
  );
  if (contact) {
    await contactActivities(contact.PrimaryKey).preload();
  }
};

const contactDetailRoute = createRoute({
  component: ContactDetailPage,
  getParentRoute: () => rootRoute,
  loader: ({ params }) => {
    // The contact is in the eager collection; its activities are a subset,
    // started here through the same live query the page reads.
    void startLoad(() => preloadContactPage(params.recordId));
  },
  path: "/contacts/$recordId",
});

const companiesRoute = createRoute({
  component: CompaniesPage,
  getParentRoute: () => rootRoute,
  loader: ({ context }) => {
    void startLoad(preloadRecords);
    void context.queryClient.prefetchQuery(summaryQueries.lastContacted());
  },
  path: "/companies",
  validateSearch: companySearchSchema,
});

const companyDetailRoute = createRoute({
  component: CompanyDetailPage,
  getParentRoute: () => rootRoute,
  loader: ({ params }) => {
    void startLoad(preloadRecords);
    void startLoad(() => companyActivities(params.company).preload());
  },
  path: "/companies/$company",
});

const pipelineRoute = createRoute({
  component: PipelinePage,
  getParentRoute: () => rootRoute,
  loader: () => {
    void startLoad(preloadRecords);
  },
  path: "/pipeline",
  validateSearch: pipelineSearchSchema,
});

const activitiesRoute = createRoute({
  component: ActivitiesPage,
  getParentRoute: () => rootRoute,
  path: "/activities",
  validateSearch: activitySearchSchema,
});

const routeTree = rootRoute.addChildren([
  dashboardRoute,
  contactsRoute,
  contactDetailRoute,
  companiesRoute,
  companyDetailRoute,
  pipelineRoute,
  activitiesRoute,
]);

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
