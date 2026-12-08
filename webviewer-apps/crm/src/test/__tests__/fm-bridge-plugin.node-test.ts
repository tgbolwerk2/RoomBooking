import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import { FM_FETCH_PROXY_PATH } from "@adk/fmdapi/internal/fm-bridge";
import { fmBridge } from "@adk/fmdapi/vite";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createServer } from "vite";
import type { ViteDevServer } from "vite";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { proxyContractCases, SCRIPT_NOT_FOUND_REASON } from "../proxy-contract";
import type { FileMakerWorld, ProxyContractCase } from "../proxy-contract";

// The real fmBridge() plugin, in a real Vite dev server. Only FileMaker Pro's
// Agent Access (loopback, port 19080) is mocked, so nothing here needs
// FileMaker — and an unmocked Agent Access request fails rather than reaching
// a FileMaker Pro that happens to be running.
const AGENT_ACCESS = "http://127.0.0.1:19080";
const TOKEN = "test-grant";
const appRoot = path.resolve(import.meta.dirname, "../../..");

interface AgentAccessCall {
  filename: string;
  parameter: string;
  scriptName: string;
}

let world: FileMakerWorld = { openFiles: [], scripts: {} };
const agentAccessCalls: AgentAccessCall[] = [];

const agentAccess = setupServer(
  http.get(`${AGENT_ACCESS}/fmp/listfiles`, () =>
    HttpResponse.json({
      files: world.openFiles.map((name) => ({
        filename: `${name}.fmp12`,
        host: null,
      })),
      schema: 1,
    })
  ),
  http.post(`${AGENT_ACCESS}/fmp/authorize`, () =>
    HttpResponse.json({ token: TOKEN })
  ),
  http.post(`${AGENT_ACCESS}/fmp/fmfetch`, async ({ request }) => {
    if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) {
      return HttpResponse.json({ error: "invalid_token" }, { status: 401 });
    }
    const call = (await request.json()) as AgentAccessCall;
    agentAccessCalls.push(call);
    const script = world.scripts[call.scriptName];
    return HttpResponse.json(
      script
        ? { ok: true, result: script(call.parameter) }
        : { ok: false, reason: SCRIPT_NOT_FOUND_REASON }
    );
  })
);

let tokenStoreDirectory: string;
let server: ViteDevServer | undefined;

/**
 * The dev server's connect stack, driven with in-memory requests. Middleware
 * mode binds no port, so this runs anywhere a test can, sandboxes included.
 */
const startDevServer = async (scenario: FileMakerWorld) => {
  world = scenario;
  server = await createServer({
    appType: "custom",
    configFile: false,
    logLevel: "silent",
    optimizeDeps: { include: [], noDiscovery: true },
    plugins: [fmBridge()],
    root: appRoot,
    server: { middlewareMode: true, watch: null },
  });
  return server;
};

// Connect's middleware API is callback-shaped, so this adapts it to a promise.
// oxlint-disable promise/avoid-new, promise/prefer-await-to-callbacks
const proxyRequest = (
  devServer: ViteDevServer,
  request: ProxyContractCase["request"]
) =>
  new Promise<{ body: Record<string, unknown>; status: number }>(
    (resolve, reject) => {
      const method = request.method ?? "POST";
      const incoming = Object.assign(
        Readable.from(
          request.body === undefined ? [] : [Buffer.from(request.body)]
        ),
        {
          // Vite's host check turns away a request that names no host.
          headers: {
            "content-type": "application/json",
            host: "localhost:5175",
          },
          method,
          url: FM_FETCH_PROXY_PATH,
        }
      );
      const headers = new Map<string, unknown>();
      const outgoing = {
        end(chunk?: string) {
          let body: Record<string, unknown>;
          try {
            body = JSON.parse(chunk ?? "null");
          } catch (error) {
            reject(error);
            return;
          }
          resolve({ body, status: outgoing.statusCode });
        },
        getHeader: (name: string) => headers.get(name.toLowerCase()),
        setHeader: (name: string, value: unknown) =>
          headers.set(name.toLowerCase(), value),
        statusCode: 200,
      };
      devServer.middlewares(
        incoming as never,
        outgoing as never,
        (error?: unknown) =>
          reject(
            error ??
              new Error(`Nothing served ${method} ${FM_FETCH_PROXY_PATH}`)
          )
      );
    }
  );
// oxlint-enable promise/avoid-new, promise/prefer-await-to-callbacks

const indexHtml = async (devServer: ViteDevServer) =>
  devServer.transformIndexHtml(
    "/",
    await readFile(path.join(appRoot, "index.html"), "utf-8")
  );

beforeAll(async () => {
  tokenStoreDirectory = await mkdtemp(path.join(tmpdir(), "fm-bridge-test-"));
  // Never read or write the developer's real Agent Access grants.
  vi.stubEnv(
    "FM_DEV_SERVER_TOKEN_STORE",
    path.join(tokenStoreDirectory, "grants.json")
  );
  vi.stubEnv("FM_DEV_SERVER_PORT", "");
  agentAccess.listen({
    onUnhandledRequest(request, print) {
      if (new URL(request.url).origin === AGENT_ACCESS) {
        print.error();
      }
    },
  });
});

beforeEach(() => {
  agentAccessCalls.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(async () => {
  await server?.close();
  server = undefined;
  agentAccess.resetHandlers();
});

afterAll(async () => {
  agentAccess.close();
  vi.unstubAllEnvs();
  await rm(tokenStoreDirectory, { force: true, recursive: true });
});

describe("fmBridge() dev server: proxy contract", () => {
  for (const contractCase of proxyContractCases) {
    it(contractCase.name, async () => {
      const devServer = await startDevServer(contractCase.world);
      const answer = await proxyRequest(devServer, contractCase.request);
      expect(answer).toEqual(contractCase.expected);
    });
  }
});

describe("fmBridge() dev server: Agent Access", () => {
  it("calls the open file's script with the granted token", async () => {
    const devServer = await startDevServer({
      openFiles: ["CRM"],
      scripts: { Echo: (param) => param },
    });
    await proxyRequest(devServer, {
      body: JSON.stringify({ param: "A-100", script: "Echo" }),
    });
    expect(agentAccessCalls).toEqual([
      expect.objectContaining({
        filename: "CRM.fmp12",
        parameter: "A-100",
        scriptName: "Echo",
      }),
    ]);
  });

  it("injects the bridge runtime into index.html when a file is open", async () => {
    const html = await indexHtml(
      await startDevServer({ openFiles: ["CRM"], scripts: {} })
    );
    expect(html).toContain("PerformScriptAsync");
    expect(html).toContain('"/__fm/fmfetch"');
    expect(html).toContain('"CRM.fmp12"');
  });

  it("injects the no-file stub into index.html when nothing is open", async () => {
    const html = await indexHtml(
      await startDevServer({ openFiles: [], scripts: {} })
    );
    expect(html).toContain("fmBridge has no FileMaker file to call");
    expect(html).not.toContain('"/__fm/fmfetch"');
  });
});
