import { callScriptOnChannel, channelFor, devServerAddress, executeDataApiOnChannel, soleOpenChannel, } from "./fm-channel-client.js";
export const buildNoChannelWarning = () => `fmBridge has no FileMaker file to call. Open the file in FileMaker Pro — it lists the files it has open at ${devServerAddress()} — or name it with the fmBridge \`fileName\` option if more than one is open.`;
export const trimToNull = (value) => {
    if (typeof value !== "string") {
        return null;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
};
/**
 * The path the dev server serves the proxy on, and the page posts to.
 *
 * Same-origin on purpose: the page cannot reach FileMaker Pro's development
 * service itself, because it is a different origin that sends no CORS headers.
 */
export const FM_FETCH_PROXY_PATH = "/__fm/fmfetch";
/** The same, for the page's `ExecuteDataAPI`. */
export const FM_DATA_API_PROXY_PATH = "/__fm/executedataapi";
const headerValue = (value) => Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
const isIpLiteral = (hostname) => hostname.startsWith("[") || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname);
/**
 * Whether a Host header names this machine rather than a domain someone else
 * controls. A page on attacker.example can resolve that name to 127.0.0.1
 * (DNS rebinding) and then counts as same-origin with the dev server, so the
 * Origin and Sec-Fetch-Site checks cannot catch it. Older Vite releases do not
 * check Host, and newer ones skip the check when `allowedHosts` is `true`.
 */
const isLocalHost = (host, allowedHosts) => {
    if (host === null) {
        return false;
    }
    let hostname;
    try {
        hostname = new URL(`http://${host}`).hostname.replace(/\.$/, "");
    }
    catch {
        return false;
    }
    if (hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        isIpLiteral(hostname)) {
        return true;
    }
    return allowedHosts.some((listed) => {
        const entry = listed.toLowerCase();
        return entry.startsWith(".")
            ? hostname === entry.slice(1) || hostname.endsWith(entry)
            : hostname === entry;
    });
};
/**
 * Why a request must not run a script, or null when it may.
 *
 * Any web page can POST to localhost, and a text/plain body needs no preflight,
 * so the method check alone lets another site run scripts in the open file.
 * Browsers label such requests; clients that send no labels (curl) pass the
 * label checks and still need a local Host and the JSON content type.
 */
export const refuseReason = (headers, allowedHosts = []) => {
    const host = headerValue(headers.host);
    if (!isLocalHost(host, allowedHosts)) {
        return {
            status: 403,
            reason: "This host is not allowed. List it in server.allowedHosts in vite.config.ts. A value of true does not count.",
        };
    }
    const site = headerValue(headers["sec-fetch-site"]);
    if (site !== null && site !== "same-origin") {
        return { status: 403, reason: "Cross-site requests are not allowed." };
    }
    const origin = headerValue(headers.origin);
    if (origin !== null) {
        let parsed = null;
        try {
            parsed = new URL(origin);
        }
        catch {
            // An unparseable Origin (including "null") is refused below.
        }
        if (parsed === null || parsed.origin !== origin || parsed.host !== host) {
            return { status: 403, reason: "Cross-origin requests are not allowed." };
        }
    }
    const type = headerValue(headers["content-type"]);
    if (type?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
        return { status: 415, reason: "Send application/json." };
    }
    return null;
};
/**
 * The page's `window.FileMaker.PerformScriptAsync`, mocked over the dev server.
 *
 * Mirrors the real one a FileMaker web viewer injects: it takes the script name
 * and an options object whose `scriptParam` is the parameter STRING VERBATIM, and
 * resolves with what the script exited with. Nothing here knows what is in the
 * parameter, which is what keeps a call behaving the same in a browser as in a
 * web viewer.
 *
 * `option` and `timeoutMs` are accepted and ignored, as they already were for
 * `PerformScriptWithOption`: the proxy carries a script name and a parameter, and
 * there is no paused script in a browser for an option to act on.
 *
 * `PerformScript` is mapped onto the same request with its answer dropped. It is
 * specified as fire-and-forget, so a caller cannot tell, and having one transport
 * is better than leaving the fire-and-forget API dead in dev.
 *
 * `ExecuteDataAPI` mirrors the web viewer's too: an object in, the parsed envelope
 * out, and a failure rejected as an `Error` carrying FileMaker's numeric `code`,
 * so a find that matched nothing is a 401 in a browser exactly as in FileMaker.
 */
export const buildChannelRuntimeScript = (fileName) => `
(() => {
  const FILE_NAME = ${JSON.stringify(fileName)};
  const PROXY = ${JSON.stringify(FM_FETCH_PROXY_PATH)};

  const post = (script, parameter) =>
    fetch(PROXY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ script: String(script ?? ""), param: typeof parameter === "string" ? parameter : String(parameter ?? "") }),
    }).then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!payload || payload.ok !== true) {
        throw new Error(
          (payload && typeof payload.reason === "string")
            ? payload.reason
            : "the dev server could not run \\"" + script + "\\" in " + FILE_NAME,
        );
      }
      return typeof payload.result === "string" ? payload.result : "";
    });

  const DATA_API_PROXY = ${JSON.stringify(FM_DATA_API_PROXY_PATH)};
  const executeDataApi = (request) =>
    fetch(DATA_API_PROXY, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ request }),
    }).then(async (response) => {
      const payload = await response.json().catch(() => null);
      if (!payload || payload.ok !== true) {
        const error = new Error(
          (payload && typeof payload.reason === "string")
            ? payload.reason
            : "the dev server could not make a Data API request in " + FILE_NAME,
        );
        if (payload && typeof payload.code === "number") {
          error.code = payload.code;
        }
        throw error;
      }
      return payload.result;
    });

  const bridge = (window.FileMaker && typeof window.FileMaker === "object") ? window.FileMaker : {};
  window.FileMaker = bridge;

  bridge.ExecuteDataAPI = executeDataApi;

  bridge.PerformScriptAsync = (script, params) => {
    const options = params || {};
    return post(script, options.scriptParam != null ? options.scriptParam : "");
  };
  bridge.PerformScript = (script, parameter) => {
    post(script, parameter).catch((error) => console.error("[fm-bridge]", error));
    return undefined;
  };
  bridge.PerformScriptWithOption = (script, parameter) => bridge.PerformScript(script, parameter);
})();
`.trim();
export const buildChannelScriptTag = (fileName) => ({
    tag: "script",
    injectTo: "head-prepend",
    children: buildChannelRuntimeScript(fileName),
});
/**
 * What the page gets when no file could be resolved at startup.
 *
 * Every entry point still EXISTS and every one rejects or logs the same reason.
 * `fmFetch` will not call anything unless `PerformScriptAsync` is there, so
 * without a stub the failure a developer sees is "the host has no
 * PerformScriptAsync" rather than the fact that explains it: FileMaker Pro does
 * not have the file open.
 */
export const buildNoChannelRuntimeScript = () => {
    const errorMessage = buildNoChannelWarning();
    return `
(() => {
  const errorMessage = ${JSON.stringify(errorMessage)};
  const report = () => {
    console.error(errorMessage);
    return undefined;
  };

  if (!window.FileMaker) {
    window.FileMaker = {
      PerformScript: report,
      PerformScriptWithOption: report,
      PerformScriptAsync: () => Promise.reject(new Error(errorMessage)),
      ExecuteDataAPI: () => Promise.reject(new Error(errorMessage)),
    };
  }
})();
`.trim();
};
export const buildNoChannelScriptTag = () => ({
    tag: "script",
    injectTo: "head-prepend",
    children: buildNoChannelRuntimeScript(),
});
export const fmBridge = (options = {}) => {
    let resolvedFileName = trimToNull(options.fileName);
    let isServeMode = true;
    let channel = null;
    const resolveChannel = async () => {
        const named = resolvedFileName
            ? await channelFor(resolvedFileName)
            : await soleOpenChannel();
        if (named) {
            resolvedFileName ??= named.name;
        }
        return named;
    };
    return {
        name: "adk-fm-bridge",
        apply(_config, { command }) {
            isServeMode = command === "serve";
            return isServeMode;
        },
        async configureServer(server) {
            if (!isServeMode) {
                return;
            }
            const configured = server.config?.server?.allowedHosts;
            const extraHosts = Array.isArray(configured) ? configured : [];
            // Both routes are the page's way out to FileMaker Pro: same-origin with the
            // dev server and cross-origin with Agent Access, so this hop is the only way
            // a browser reaches an open file at all. They share every check, and differ
            // only in what they send once a file is resolved.
            const serveProxy = (path, handle) => {
                server.middlewares.use(path, (req, res) => {
                    const reply = ({ status, body }) => {
                        res.statusCode = status;
                        res.setHeader("content-type", "application/json");
                        res.end(JSON.stringify(body));
                    };
                    if (req.method !== "POST") {
                        reply({ status: 405, body: { ok: false, reason: "Use POST." } });
                        return;
                    }
                    const refused = refuseReason(req.headers, extraHosts);
                    if (refused) {
                        reply({
                            status: refused.status,
                            body: { ok: false, reason: refused.reason },
                        });
                        return;
                    }
                    const chunks = [];
                    req.on("data", (chunk) => chunks.push(chunk));
                    req.on("end", () => {
                        void (async () => {
                            let body;
                            try {
                                body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                            }
                            catch {
                                reply({
                                    status: 400,
                                    body: { ok: false, reason: "Body was not JSON." },
                                });
                                return;
                            }
                            // Re-resolved per call rather than captured at startup: a file
                            // closed or re-opened mid-session stops being listed, and calling
                            // a name the service no longer has fails in a way that reads as a
                            // broken script.
                            const live = (await resolveChannel()) ?? channel;
                            if (!live) {
                                reply({
                                    status: 503,
                                    body: { ok: false, reason: buildNoChannelWarning() },
                                });
                                return;
                            }
                            channel = live;
                            reply(await handle(body, live));
                        })();
                    });
                });
            };
            serveProxy(FM_FETCH_PROXY_PATH, async (body, live) => {
                const script = typeof body.script === "string" ? body.script : "";
                const param = typeof body.param === "string" ? body.param : "";
                if (!script) {
                    return {
                        status: 400,
                        body: { ok: false, reason: "No script named." },
                    };
                }
                const called = await callScriptOnChannel(live, script, param);
                return {
                    status: called.ok ? 200 : (called.status ?? 502),
                    body: called,
                };
            });
            serveProxy(FM_DATA_API_PROXY_PATH, async (body, live) => {
                const request = body.request;
                if (!request || typeof request !== "object" || Array.isArray(request)) {
                    return {
                        status: 400,
                        body: { ok: false, reason: "No Data API request object." },
                    };
                }
                const called = await executeDataApiOnChannel(live, request);
                return {
                    status: called.ok ? 200 : (called.status ?? 502),
                    body: called,
                };
            });
            channel = await resolveChannel();
            if (channel) {
                console.info(`fmBridge is calling scripts in "${channel.name}" over FileMaker Pro's Agent Access. The first call asks FileMaker Pro for access to the file — answer the prompt it puts up.`);
                return;
            }
            console.warn(buildNoChannelWarning());
        },
        async transformIndexHtml() {
            if (!isServeMode) {
                return;
            }
            channel ??= await resolveChannel();
            return [
                channel
                    ? buildChannelScriptTag(channel.name)
                    : buildNoChannelScriptTag(),
            ];
        },
    };
};
