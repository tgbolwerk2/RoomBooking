import { FileMakerError } from "./client-types.js";
/**
 * The same waits `fmFetch` uses, for the same race: a web viewer installs
 * `window.FileMaker` after the page starts running, so a request made at module
 * load can arrive before there is anything to call.
 */
const RETRY_DELAYS_MS = [250, 500, 1000];
/** FileMaker's code for a web viewer whose Data API option is off. */
const DATA_API_NOT_ALLOWED = 9;
const wait = (ms) => new Promise((resolve) => {
    setTimeout(resolve, ms);
});
const unavailableError = () => window.FileMaker
    ? new Error("Could not make a Data API request. It needs FileMaker Pro 26.1.2 or later: this FileMaker provides 'window.FileMaker' but not its 'ExecuteDataAPI' function. Update FileMaker Pro to 26.1.2 or later to use this app.")
    : new Error("Could not make a Data API request. 'window.FileMaker' was not available, so this page is not running in a FileMaker web viewer.");
/**
 * FileMaker rejects with an `Error` carrying a numeric `code`. Turned into the
 * `FileMakerError` the rest of the client already understands, so a find that
 * matched nothing (401) reads the same here as from any other adapter, and
 * `ignoreEmptyResult` keeps working.
 */
const toFileMakerError = (error) => {
    if (!(error instanceof Error)) {
        return new FileMakerError("500", String(error));
    }
    const code = error.code;
    if (typeof code !== "number" || !Number.isFinite(code) || code === 0) {
        return error;
    }
    if (code === DATA_API_NOT_ALLOWED) {
        return new FileMakerError(String(code), `${error.message} Turn on "Allow JavaScript to execute Data API requests" in this web viewer's setup in FileMaker Pro.`);
    }
    return new FileMakerError(String(code), error.message);
};
/**
 * Runs one Data API request through the web viewer's own `ExecuteDataAPI` and
 * resolves with the response envelope. A request FileMaker accepted and rejected
 * is never retried: it already ran.
 */
export async function executeDataApi(request) {
    for (let attempt = 0;; attempt++) {
        const call = window.FileMaker?.ExecuteDataAPI;
        if (call) {
            try {
                return await call.call(window.FileMaker, request);
            }
            catch (error) {
                throw toFileMakerError(error);
            }
        }
        const delay = RETRY_DELAYS_MS[attempt];
        if (delay === undefined) {
            throw unavailableError();
        }
        await wait(delay);
    }
}
