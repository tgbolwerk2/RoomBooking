import type { HtmlTagDescriptor, Plugin } from "vite";
export declare const buildNoChannelWarning: () => string;
export interface FmBridgeOptions {
    /**
     * Which open file to call, when FileMaker Pro has more than one. With one open
     * file this is not needed; with several there is nothing to choose between them.
     */
    fileName?: string;
}
export declare const trimToNull: (value: unknown) => string | null;
/**
 * The path the dev server serves the proxy on, and the page posts to.
 *
 * Same-origin on purpose: the page cannot reach FileMaker Pro's development
 * service itself, because it is a different origin that sends no CORS headers.
 */
export declare const FM_FETCH_PROXY_PATH = "/__fm/fmfetch";
/** The same, for the page's `ExecuteDataAPI`. */
export declare const FM_DATA_API_PROXY_PATH = "/__fm/executedataapi";
/**
 * Why a request must not run a script, or null when it may.
 *
 * Any web page can POST to localhost, and a text/plain body needs no preflight,
 * so the method check alone lets another site run scripts in the open file.
 * Browsers label such requests; clients that send no labels (curl) pass the
 * label checks and still need a local Host and the JSON content type.
 */
export declare const refuseReason: (headers: {
    host?: string | string[];
    origin?: string | string[];
    "sec-fetch-site"?: string | string[];
    "content-type"?: string | string[];
}, allowedHosts?: readonly string[]) => {
    status: number;
    reason: string;
} | null;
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
export declare const buildChannelRuntimeScript: (fileName: string) => string;
export declare const buildChannelScriptTag: (fileName: string) => HtmlTagDescriptor;
/**
 * What the page gets when no file could be resolved at startup.
 *
 * Every entry point still EXISTS and every one rejects or logs the same reason.
 * `fmFetch` will not call anything unless `PerformScriptAsync` is there, so
 * without a stub the failure a developer sees is "the host has no
 * PerformScriptAsync" rather than the fact that explains it: FileMaker Pro does
 * not have the file open.
 */
export declare const buildNoChannelRuntimeScript: () => string;
export declare const buildNoChannelScriptTag: () => HtmlTagDescriptor;
export declare const fmBridge: (options?: FmBridgeOptions) => Plugin;
