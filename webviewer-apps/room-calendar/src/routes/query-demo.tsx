import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

// EXAMPLE ROUTE, kept as reference code: nothing in the app links here, so
// users never see it. It shows the two patterns most new routes need: loading
// data through React Query, and a router Link between pages. Swap `queryFn` for
// an fmFetch call or a generated layout client to load real FileMaker data.
const getConnectionHint = (): string =>
  "Use fmFetch or generated clients once your FileMaker file is ready.";

export const QueryDemoPage = () => {
  const hintQuery = useQuery({
    queryFn: getConnectionHint,
    queryKey: ["starter-connection-hint"] as const,
  });

  return (
    <main className="bg-muted dark:bg-background flex min-h-screen items-center justify-center px-4 py-12 sm:px-8">
      <section className="border-border/60 bg-card w-full max-w-xl rounded-2xl border p-8 shadow-sm">
        <p className="text-primary text-sm font-medium">React Query ready</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          TanStack Query is preconfigured
        </h1>
        <p className="text-muted-foreground mt-3 text-sm leading-6">
          This route is rendered by TanStack Router using memory history, which
          web viewer apps need in order to work in WebDirect.
        </p>

        <div className="bg-muted mt-6 rounded-xl p-4 text-sm">
          {hintQuery.isLoading ? "Loading starter data..." : hintQuery.data}
        </div>

        <Link
          className="text-primary mt-6 inline-flex items-center gap-2 text-sm font-medium hover:opacity-80"
          to="/"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Back to the canvas
        </Link>
      </section>
    </main>
  );
};
