import { globalSettings } from "@adk/fmdapi";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import React from "react";
import ReactDOM from "react-dom/client";

import "./index.css";
import { queryClient } from "./data/query-client";
import { installNativeCommands } from "./lib/native-commands";
import { ThemeProvider } from "./lib/theme";
import { createAppRouter } from "./router";

// The layout ADK created for this app holds one web viewer, and it is named
// `web`. FileMaker returns every fmFetch callback to the viewer object of this
// name, so the two spellings are one setting in two places: change this alone
// and the app still renders but loses every request it makes.
globalSettings.setWebViewerName("web");

document.title = "CRM";
document.documentElement.lang = "en-US";

// FileMaker's menu items call window.adkCommand, so it exists from the start.
installNativeCommands();

// The QueryClient the TanStack DB collections are built on (src/data).
const routerPromise = createAppRouter(queryClient);

const BootstrapPending = () => (
  <main className="flex min-h-screen items-center justify-center">
    <div className="border-muted border-t-primary h-16 w-16 animate-spin rounded-full border-6" />
  </main>
);

const AppRouter = () => {
  const router = React.use(routerPromise);

  return <RouterProvider router={router} />;
};

const rootElement = document.querySelector("#root");
if (!rootElement) {
  throw new Error("Root element with id 'root' not found");
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <React.Suspense fallback={<BootstrapPending />}>
          <AppRouter />
        </React.Suspense>
      </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>
);
