import { describe, expect, it } from "vitest";

import { FM_FETCH_PROXY_PATH, mockDevServer } from "../mock-dev-server";
import { proxyContractCases, sendContractRequest } from "../proxy-contract";

describe("mock dev server: proxy contract", () => {
  for (const contractCase of proxyContractCases) {
    it(contractCase.name, async () => {
      for (const [name, script] of Object.entries(contractCase.world.scripts)) {
        mockDevServer.script(name, script);
      }
      if (contractCase.world.openFiles.length === 0) {
        mockDevServer.closeFile();
      }
      const answer = await sendContractRequest(
        FM_FETCH_PROXY_PATH,
        contractCase.request
      );
      expect(answer).toEqual(contractCase.expected);
    });
  }
});

describe("mock dev server: helpers", () => {
  it("records every call a script receives", async () => {
    mockDevServer.scriptResult("Get Contact", "12");
    await sendContractRequest(FM_FETCH_PROXY_PATH, {
      body: JSON.stringify({ param: "A-100", script: "Get Contact" }),
    });
    expect(mockDevServer.callsTo("Get Contact")).toEqual([
      { param: "A-100", script: "Get Contact" },
    ]);
  });

  it("JSON-encodes a handler result that is not a string", async () => {
    mockDevServer.scriptResult("Get Contact", { openDeals: 12 });
    const answer = await sendContractRequest(FM_FETCH_PROXY_PATH, {
      body: JSON.stringify({ script: "Get Contact" }),
    });
    expect(answer.body).toEqual({ ok: true, result: '{"openDeals":12}' });
  });

  it("reports a handler that throws as an in-band script failure", async () => {
    mockDevServer.script("Log Activity", () => {
      throw new Error("Contact is required");
    });
    const answer = await sendContractRequest(FM_FETCH_PROXY_PATH, {
      body: JSON.stringify({ script: "Log Activity" }),
    });
    expect(answer).toEqual({
      body: { ok: false, reason: "Contact is required", status: 200 },
      status: 200,
    });
  });

  it("reopens the file after closeFile", async () => {
    mockDevServer.scriptResult("Ping", "pong").closeFile().openFile();
    const answer = await sendContractRequest(FM_FETCH_PROXY_PATH, {
      body: JSON.stringify({ script: "Ping" }),
    });
    expect(answer.status).toBe(200);
  });
});
