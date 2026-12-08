import { fmFetch } from "@adk/fmdapi";
import { describe, expect, it, vi } from "vitest";

import { uninstallFileMakerBridge } from "@/test/filemaker-bridge";
import { mockDevServer } from "@/test/mock-dev-server";

describe("fmFetch through the dev server", () => {
  it("sends an object parameter as its JSON", async () => {
    mockDevServer.scriptResult("Log Activity", "");
    await fmFetch("Log Activity", {
      contactId: "C-1",
      minutes: 4,
    });
    expect(mockDevServer.callsTo("Log Activity")[0]?.param).toBe(
      '{"contactId":"C-1","minutes":4}'
    );
  });

  it("sends a string parameter verbatim", async () => {
    mockDevServer.scriptResult("Go to Entry Field", "");
    await fmFetch("Go to Entry Field", '{"already":"json"}');
    expect(mockDevServer.callsTo("Go to Entry Field")[0]?.param).toBe(
      '{"already":"json"}'
    );
  });

  it("parses a JSON result", async () => {
    mockDevServer.scriptResult("Get Contact", { id: "A-100", openDeals: 12 });
    await expect(fmFetch("Get Contact", {})).resolves.toEqual({
      id: "A-100",
      openDeals: 12,
    });
  });

  it("passes a plain-text result through", async () => {
    mockDevServer.scriptResult("Get Contact", "not found");
    await expect(fmFetch("Get Contact", {})).resolves.toBe("not found");
  });

  it("resolves undefined for a script that exits with nothing", async () => {
    mockDevServer.scriptResult("Go to Entry Field");
    await expect(fmFetch("Go to Entry Field", {})).resolves.toBeUndefined();
  });

  it("rejects when the script fails", async () => {
    mockDevServer.script("Log Activity", () => {
      throw new Error("Contact is required");
    });
    await expect(fmFetch("Log Activity", {})).rejects.toThrow(
      "Contact is required"
    );
  });

  it("rejects once window.FileMaker never appears", async () => {
    vi.useFakeTimers();
    try {
      uninstallFileMakerBridge();
      const call = fmFetch("Get Contact", {});
      const settled = expect(call).rejects.toThrow(
        "'window.FileMaker' was not available"
      );
      await vi.runAllTimersAsync();
      await settled;
    } finally {
      vi.useRealTimers();
    }
  });
});
