/**
 * @private
 *
 * Deliberately stores nothing. A result now comes back as the called script's own
 * `Exit Script` value, so there is no callback to aim at a named web viewer and
 * nothing left for this to select.
 */
declare function setWebViewerName(_name: string): void;
/**
 * globalSettings
 */
export declare const globalSettings: {
    /**
     * Retained so an app scaffolded before the direct call path keeps compiling —
     * the generated `app.tsx` calls this at module scope. It no longer selects
     * anything: a result comes back as the script's own `Exit Script` value rather
     * than being pushed into a named web viewer, so there is no web viewer to name.
     *
     * @param name the Layout Object Name of the FileMaker Web Viewer to callback too
     */
    setWebViewerName: typeof setWebViewerName;
};
/**
 * Call a script in FileMaker, and get a response from the script either as a Promise or through a callback
 *
 * The script is performed DIRECTLY and the promise settles with what it exited
 * with, so a script called this way has to end with `Exit Script [ Result ]` on
 * every path. A script that exits with nothing resolves as `undefined`.
 *
 * @param scriptName the name of the script to call. The script does have to follow conventions (see docs)
 * @param data the script parameter, sent as itself: an object arrives as that
 * object, an array as that array, and a string verbatim. Read it in FileMaker with
 * `Get ( ScriptParameter )`.
 */
export declare function fmFetch<T = unknown>(scriptName: string, data: string | object): Promise<T>;
export declare function fmFetch<T = unknown>(scriptName: string, data: string | object, 
/**
 * @param cb callback function to call when the script is done
 */
callback: (result: T) => void): Promise<void>;
/**
 * calls a FileMaker Script without a callback or a promise
 */
export declare function callFMScript<ScriptParams extends string | Record<string, unknown> = Record<string, unknown>>(scriptName: string, data?: ScriptParams, option?: FMScriptOption): void;
export declare const FMScriptOption: {
    readonly CONTINUE: "0";
    readonly HALT: "1";
    readonly EXIT: "2";
    readonly RESUME: "3";
    readonly PAUSE: "4";
    readonly SUSPEND_AND_RESUME: "5";
};
type FMScriptOption = (typeof FMScriptOption)[keyof typeof FMScriptOption];
export {};
