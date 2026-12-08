import { buildNoChannelWarning } from "@adk/fmdapi/internal/fm-bridge";

/**
 * What the Vite dev server's `/__fm/fmfetch` proxy answers, as cases both sides
 * must pass: the MSW mock the dom tests use, and the real `fmBridge()` plugin
 * running against a mocked Agent Access. When the plugin changes, the node
 * project fails before the mock silently drifts from it.
 */

/** What FileMaker Pro's Agent Access answers, in band, for a script that does not exist. */
export const SCRIPT_NOT_FOUND_REASON = "Script not found, or not permitted";

/** The FileMaker side of a case: which files are open and what their scripts exit with. */
export interface FileMakerWorld {
  readonly openFiles: readonly string[];
  readonly scripts: Readonly<Record<string, (param: string) => string>>;
}

export interface ProxyContractCase {
  readonly name: string;
  readonly world: FileMakerWorld;
  readonly request: { readonly method?: string; readonly body?: string };
  readonly expected: {
    readonly status: number;
    readonly body: Record<string, unknown>;
  };
}

const fileOpen = (scripts: FileMakerWorld["scripts"] = {}): FileMakerWorld => ({
  openFiles: ["CRM"],
  scripts,
});

const call = (script: string, param = "") => ({
  body: JSON.stringify({ param, script }),
});

export const proxyContractCases: readonly ProxyContractCase[] = [
  {
    expected: { body: { ok: true, result: '{"openDeals":12}' }, status: 200 },
    name: "returns the script's exit result verbatim",
    request: call("Get Contact", "A-100"),
    world: fileOpen({ "Get Contact": () => '{"openDeals":12}' }),
  },
  {
    expected: {
      body: { ok: true, result: '{"id":"A-100","qty":3}' },
      status: 200,
    },
    name: "passes the parameter to the script unchanged",
    request: call("Echo", '{"id":"A-100","qty":3}'),
    world: fileOpen({ Echo: (param) => param }),
  },
  {
    expected: { body: { ok: true, result: "" }, status: 200 },
    name: "returns an empty result for a script that exits with nothing",
    request: call("Do Nothing"),
    world: fileOpen({ "Do Nothing": () => "" }),
  },
  {
    expected: {
      body: { ok: false, reason: SCRIPT_NOT_FOUND_REASON, status: 200 },
      status: 200,
    },
    name: "reports a missing script in band, with a 200",
    request: call("No Such Script"),
    world: fileOpen(),
  },
  {
    expected: {
      body: { ok: false, reason: "Body was not JSON." },
      status: 400,
    },
    name: "rejects a body that is not JSON",
    request: { body: "script=Echo" },
    world: fileOpen(),
  },
  {
    expected: { body: { ok: false, reason: "No script named." }, status: 400 },
    name: "rejects a call that names no script",
    request: { body: JSON.stringify({ param: "x" }) },
    world: fileOpen(),
  },
  {
    expected: { body: { ok: false, reason: "Use POST." }, status: 405 },
    name: "only accepts POST",
    request: { method: "GET" },
    world: fileOpen(),
  },
  {
    expected: {
      body: { ok: false, reason: buildNoChannelWarning() },
      status: 503,
    },
    name: "answers 503 when FileMaker Pro has no file open",
    request: call("Get Contact"),
    world: { openFiles: [], scripts: {} },
  },
];

/** Sends a case's request to a proxy URL and reads back what the contract compares. */
export const sendContractRequest = async (
  url: string,
  request: ProxyContractCase["request"]
) => {
  const method = request.method ?? "POST";
  const response = await fetch(url, {
    body: method === "POST" ? request.body : undefined,
    headers:
      method === "POST" ? { "content-type": "application/json" } : undefined,
    method,
  });
  return {
    body: (await response.json()) as Record<string, unknown>,
    status: response.status,
  };
};
