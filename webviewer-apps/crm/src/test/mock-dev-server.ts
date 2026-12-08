import {
  buildNoChannelWarning,
  FM_FETCH_PROXY_PATH,
} from "@adk/fmdapi/internal/fm-bridge";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import { createMockDataApi } from "./mock-data-api";
import type { MockDataApi } from "./mock-data-api";
import { SCRIPT_NOT_FOUND_REASON } from "./proxy-contract";

export { FM_FETCH_PROXY_PATH } from "@adk/fmdapi/internal/fm-bridge";
export { SCRIPT_NOT_FOUND_REASON } from "./proxy-contract";

export interface ScriptCall {
  readonly script: string;
  readonly param: string;
}

/**
 * A handler stands in for one FileMaker script. It receives the parameter
 * string exactly as FileMaker would (`Get ( ScriptParameter )`), and whatever it
 * returns is the script's `Exit Script` result: a string goes back verbatim,
 * anything else is JSON-encoded, `undefined` exits with nothing.
 */
export type ScriptHandler = (param: string, call: ScriptCall) => unknown;

/** The body the proxy accepts. */
interface ProxyRequest {
  script?: unknown;
  param?: unknown;
}

const encodeResult = (value: unknown): string => {
  if (value === undefined) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  return JSON.stringify(value);
};

/**
 * Mocks the Vite dev server's FileMaker proxy.
 *
 * Mirrors `fmBridge()` from @adk/fmdapi/vite status for status: anything but
 * POST is 405, a non-JSON body is 400, a missing script name is 400, no open
 * file is 503, and a script that ran is 200 with `{ ok, result }` or
 * `{ ok: false, reason, status }` in band. `proxy-contract.ts` holds both this
 * and the real plugin to those answers.
 */
export class MockDevServer {
  readonly calls: ScriptCall[] = [];

  private readonly scripts = new Map<string, ScriptHandler>();

  private fileOpen = true;

  /** While set, every script waits for it: FileMaker "busy". */
  private gate: Promise<boolean> | undefined;

  private releaseGate: (() => void) | undefined;

  private readonly server = setupServer(
    http.all(FM_FETCH_PROXY_PATH, ({ request }) => this.handle(request))
  );

  listen() {
    this.server.listen({ onUnhandledRequest: "error" });
  }

  close() {
    this.server.close();
  }

  /** Forget every registered script and recorded call; the file is open again. */
  reset() {
    this.release();
    this.scripts.clear();
    this.calls.length = 0;
    this.fileOpen = true;
    this.server.resetHandlers();
  }

  /**
   * Hold every script call until `release()`: the calls are recorded at once,
   * but FileMaker does not answer them. Lets a test look at the screen
   * between a click and FileMaker's answer.
   */
  hold(): this {
    if (!this.gate) {
      const { promise, resolve } = Promise.withResolvers<boolean>();
      this.gate = promise;
      this.releaseGate = () => resolve(true);
    }
    return this;
  }

  /** Let held calls, and later ones, through. */
  release(): this {
    this.releaseGate?.();
    this.gate = undefined;
    this.releaseGate = undefined;
    return this;
  }

  /** Register what a named FileMaker script does. */
  script(name: string, handler: ScriptHandler): this {
    this.scripts.set(name, handler);
    return this;
  }

  /** Register a script that exits with a fixed result. */
  scriptResult(name: string, result?: unknown): this {
    return this.script(name, () => result);
  }

  /** Simulate FileMaker Pro closing the file: every call answers 503. */
  closeFile(): this {
    this.fileOpen = false;
    return this;
  }

  openFile(): this {
    this.fileOpen = true;
    return this;
  }

  /** Every call made to one script. */
  callsTo(script: string): ScriptCall[] {
    return this.calls.filter((call) => call.script === script);
  }

  /**
   * Register the `ADK_execute_data_api` script backed by in-memory layouts, so
   * generated layout clients work against seeded records.
   */
  dataApi(scriptName = "ADK_execute_data_api"): MockDataApi {
    const api = createMockDataApi();
    this.script(scriptName, (param) => api.execute(param));
    return api;
  }

  private async handle(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return HttpResponse.json(
        { ok: false, reason: "Use POST." },
        { status: 405 }
      );
    }
    let body: ProxyRequest;
    try {
      body = (await request.json()) as ProxyRequest;
    } catch {
      return HttpResponse.json(
        { ok: false, reason: "Body was not JSON." },
        { status: 400 }
      );
    }
    const script = typeof body.script === "string" ? body.script : "";
    const param = typeof body.param === "string" ? body.param : "";
    if (!script) {
      return HttpResponse.json(
        { ok: false, reason: "No script named." },
        { status: 400 }
      );
    }
    if (!this.fileOpen) {
      return HttpResponse.json(
        { ok: false, reason: buildNoChannelWarning() },
        { status: 503 }
      );
    }
    const call: ScriptCall = { param, script };
    this.calls.push(call);
    if (this.gate) {
      await this.gate;
    }
    const handler = this.scripts.get(script);
    if (!handler) {
      return HttpResponse.json({
        ok: false,
        reason: SCRIPT_NOT_FOUND_REASON,
        status: 200,
      });
    }
    try {
      const result = await handler(param, call);
      return HttpResponse.json({ ok: true, result: encodeResult(result) });
    } catch (error) {
      return HttpResponse.json({
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
        status: 200,
      });
    }
  }
}

/** The one instance the setup file wires into every test. */
export const mockDevServer = new MockDevServer();
