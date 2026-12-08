import { describe, expect, it, vi } from "vitest";

import { installOfflineFileMakerBridge } from "@/test/filemaker-bridge";
import { mockDevServer } from "@/test/mock-dev-server";

// The page-side runtime the dev server injects, running against the mocked proxy.
const fileMaker = () => {
  if (!window.FileMaker) {
    throw new Error("The bridge is not installed");
  }
  return window.FileMaker;
};

describe("window.FileMaker in the dev server", () => {
  it("resolves PerformScriptAsync with the script's result", async () => {
    mockDevServer.scriptResult("Get Contact", '{"openDeals":12}');
    await expect(
      fileMaker().PerformScriptAsync("Get Contact", { scriptParam: "A-100" })
    ).resolves.toBe('{"openDeals":12}');
    expect(mockDevServer.callsTo("Get Contact")).toEqual([
      { param: "A-100", script: "Get Contact" },
    ]);
  });

  it("rejects PerformScriptAsync with the proxy's reason", async () => {
    await expect(
      fileMaker().PerformScriptAsync("No Such Script")
    ).rejects.toThrow("Script not found, or not permitted");
  });

  it("rejects with the no-file explanation when the proxy has no file", async () => {
    mockDevServer.closeFile();
    await expect(fileMaker().PerformScriptAsync("Get Contact")).rejects.toThrow(
      "fmBridge has no FileMaker file to call"
    );
  });

  it("sends PerformScript fire-and-forget", async () => {
    mockDevServer.scriptResult("Go to Entry Field", "");
    fileMaker().PerformScript("Go to Entry Field", "Company");
    await vi.waitFor(() =>
      expect(mockDevServer.callsTo("Go to Entry Field")).toEqual([
        { param: "Company", script: "Go to Entry Field" },
      ])
    );
  });

  it("installs a stub that rejects when the dev server found no file", async () => {
    installOfflineFileMakerBridge();
    await expect(fileMaker().PerformScriptAsync("Get Contact")).rejects.toThrow(
      "fmBridge has no FileMaker file to call"
    );
    expect(mockDevServer.calls).toEqual([]);
  });
});
