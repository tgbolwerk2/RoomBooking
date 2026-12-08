const FM_FETCH_FILEMAKER_RETRY_DELAYS_MS = [250, 500, 1000];
const FILEMAKER_UNAVAILABLE_MESSAGE = "'window.FileMaker' was not available";
/**
 * @private
 *
 * Deliberately stores nothing. A result now comes back as the called script's own
 * `Exit Script` value, so there is no callback to aim at a named web viewer and
 * nothing left for this to select.
 */
function setWebViewerName(_name) {
    // no-op
}
/**
 * globalSettings
 */
export const globalSettings = {
    /**
     * Retained so an app scaffolded before the direct call path keeps compiling —
     * the generated `app.tsx` calls this at module scope. It no longer selects
     * anything: a result comes back as the script's own `Exit Script` value rather
     * than being pushed into a named web viewer, so there is no web viewer to name.
     *
     * @param name the Layout Object Name of the FileMaker Web Viewer to callback too
     */
    setWebViewerName,
};
export function fmFetch(scriptName, data, callback) {
    if (callback) {
        return _execScriptWithFileMakerRetry(scriptName, data, callback);
    }
    return new Promise((resolve, reject) => {
        _execScriptWithFileMakerRetry(scriptName, data, (result) => {
            resolve(result);
        }, reject).catch(reject);
    });
}
/**
 * @private
 *
 * Calls the script and settles the caller with what it exited with.
 *
 * DIRECTLY — the script named here is the script FileMaker runs. There is no
 * wrapper script in between and no callback coming back into this page, because
 * `PerformScriptAsync` resolves with the called script's `Exit Script` result and
 * every ADK script ends with one.
 */
async function _execScript(scriptName, data, cb, reject) {
    const performScriptAsync = window.FileMaker?.PerformScriptAsync;
    if (!performScriptAsync) {
        throw new Error(`Could not call script, '${scriptName}'. ${FILEMAKER_UNAVAILABLE_MESSAGE} with a 'PerformScriptAsync' function at the time this function was called.`);
    }
    let raw;
    try {
        raw = await performScriptAsync.call(window.FileMaker, scriptName, {
            scriptParam: buildScriptParameter(scriptName, data),
        });
    }
    catch (error) {
        const failure = error instanceof Error ? error : new Error(String(error));
        // The callback form hands back no promise and so has no error channel; the
        // console is the only place a failure can be reported to it at all.
        if (reject) {
            reject(failure);
        }
        else {
            console.error(`The fmFetch call to "${scriptName}" failed, and no callback will fire`, failure);
        }
        return;
    }
    cb(parseResult(raw));
}
/**
 * A script that exits with a JSON object is the convention. One that exits with a
 * bare string, or with nothing, is still a legitimate answer, so it is passed
 * through as itself rather than being reported as a failure to parse.
 */
function parseResult(raw) {
    if (raw === "") {
        return undefined;
    }
    try {
        return JSON.parse(raw);
    }
    catch {
        return raw;
    }
}
/**
 * The script parameter, which is whatever the caller passed and nothing more.
 *
 * A STRING IS PASSED THROUGH VERBATIM. A script parameter is text as far as
 * FileMaker is concerned, so a caller that hands us text has already written the
 * parameter; encoding it would deliver a quoted, escaped JSON string to a script
 * that asked for the characters it gave us. That includes a string that happens to
 * be valid JSON — re-encoding would double it.
 *
 * Anything else is its own JSON. NOT WRAPPED: an object arrives at the script as
 * that object and an array as that array, so `JSONGetElement ( $param ; "id" )`
 * reads what the caller wrote at the top level. The old `{ data }` envelope only
 * existed to carry a callback id alongside the payload, and FileMaker returns the
 * result itself now, so there is nothing left to carry. An app that wants an
 * envelope can build one on top of this.
 */
function buildScriptParameter(scriptName, data) {
    if (typeof data === "string") {
        return data;
    }
    try {
        return JSON.stringify(data);
    }
    catch (error) {
        // Circular, a BigInt, a throwing toJSON. Reported rather than coerced:
        // `String(data)` would send "[object Object]" and the script would run
        // happily against a parameter with nothing in it. fmFetch has an error
        // channel, so it can say so instead.
        throw new Error(`Could not call script, '${scriptName}'. Its parameter could not be encoded as JSON: ${error instanceof Error ? error.message : String(error)}. Pass a plain string to send it verbatim.`);
    }
}
function isFileMakerUnavailableError(error) {
    return (error instanceof Error &&
        error.message.includes(FILEMAKER_UNAVAILABLE_MESSAGE));
}
/**
 * A host that still has a `window.FileMaker` without `PerformScriptAsync` once
 * the retries are spent is a FileMaker version that predates it (26.0.x
 * injects `PerformScript` and `PerformScriptWithOption` only), not a host
 * that is late to install it. The generic "not available at the time" text
 * reads as a timing problem there and sends people the wrong way.
 */
function missingPerformScriptAsyncError(scriptName) {
    return new Error(`Could not call script, '${scriptName}'. fmFetch needs FileMaker Pro 26.1 or later: this FileMaker provides 'window.FileMaker' but not its 'PerformScriptAsync' function. Update FileMaker Pro to 26.1 or later to use this app.`);
}
function wait(ms) {
    return new Promise((resolve) => {
        setTimeout(resolve, ms);
    });
}
/**
 * Retries only the "FileMaker is not on `window` yet" case, which is a race
 * against the host installing it rather than a failure of the call. A script that
 * ran and rejected is not retried: it already ran.
 */
async function _execScriptWithFileMakerRetry(scriptName, data, cb, reject) {
    for (let attempt = 0;; attempt++) {
        try {
            await _execScript(scriptName, data, cb, reject);
            return;
        }
        catch (error) {
            if (!isFileMakerUnavailableError(error)) {
                throw error;
            }
            const delay = FM_FETCH_FILEMAKER_RETRY_DELAYS_MS[attempt];
            if (!delay) {
                throw window.FileMaker
                    ? missingPerformScriptAsyncError(scriptName)
                    : error;
            }
            await wait(delay);
        }
    }
}
export function callFMScript(scriptName, data, option) {
    let params = data;
    try {
        if (typeof data !== "string") {
            params = JSON.stringify(data);
        }
    }
    catch {
        // Ignore JSON stringify errors, use data as-is
    }
    if (!window.FileMaker) {
        throw new Error(`Could not call script, '${scriptName}'. 'window.FileMaker' was not available at the time this function was called.`);
    }
    if (option) {
        window.FileMaker.PerformScriptWithOption(scriptName, params, option);
    }
    else {
        window.FileMaker.PerformScript(scriptName, params);
    }
}
export const FMScriptOption = {
    CONTINUE: "0",
    HALT: "1",
    EXIT: "2",
    RESUME: "3",
    PAUSE: "4",
    SUSPEND_AND_RESUME: "5",
};
