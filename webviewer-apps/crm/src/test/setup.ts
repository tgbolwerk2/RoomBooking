import "@testing-library/jest-dom/vitest";
import { setTimeout as sleep } from "node:timers/promises";

import { cleanup } from "@testing-library/react";
import type * as TestingLibraryModule from "@testing-library/react";
import { toast } from "sonner";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

import { forgetLiveQueries } from "@/data/live-queries";
import { queryClient } from "@/data/query-client";
import { resetDataLayer } from "@/data/reset";

import {
  installFileMakerBridge,
  uninstallFileMakerBridge,
} from "./filemaker-bridge";
import { mockDevServer } from "./mock-dev-server";

// Every test file's text queries ignore no-break spaces; see plain-spaces.ts.
vi.mock("@testing-library/react", async (importOriginal) => {
  const library = await importOriginal<typeof TestingLibraryModule>();
  const { plainSpaceQueries } = await import("./plain-spaces");
  return { ...library, ...plainSpaceQueries(library) };
});

/** Longer than useLiveQuery's 1 ms gcTime, so unmounted queries are gone. */
const LIVE_QUERY_GC_MS = 10;

// One MSW server for the whole run; each test starts with no scripts registered
// and the FileMaker file "open", exactly as `pnpm dev` would find it.
beforeAll(() => {
  mockDevServer.listen();
  // No retries, so a failure shows at once; otherwise as main.tsx has it.
  queryClient.setDefaultOptions({
    queries: { retry: false, staleTime: 15_000 },
  });
});

beforeEach(() => {
  mockDevServer.reset();
  installFileMakerBridge();
});

afterEach(async () => {
  cleanup();
  // The collections and the QueryClient are module singletons: put them back
  // as the app starts them, so no test sees another's rows. Live queries go
  // first (useLiveQuery's collect 1 ms after unmount), or they would reload
  // into the next test as soon as their sources restart.
  mockDevServer.release();
  await forgetLiveQueries();
  await sleep(LIVE_QUERY_GC_MS);
  await resetDataLayer();
  // Sonner keeps toasts in a module-level store that outlives the Toaster, so
  // one test's toast would otherwise appear in the next test's page.
  toast.dismiss();
  uninstallFileMakerBridge();
});

afterAll(() => {
  mockDevServer.close();
});
