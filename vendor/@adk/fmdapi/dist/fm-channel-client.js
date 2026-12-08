/**
 * Reaching an open FileMaker file from Node, over Agent Access
 * FileMaker Pro publishes on loopback.
 *
 * ONE SERVICE, ONE PORT, AND A GRANT PER FILE. FileMaker Pro used to publish a
 * listener for each open file and a manifest on disk naming their ports; there is
 * now a single service on a fixed port that lists the open files itself and names
 * the file in the body of a call. Nothing is read off disk to find it, so a file
 * opened, closed or re-opened mid-session needs no rediscovery.
 *
 * Running a script needs a bearer token, and getting one puts a prompt in front of
 * the person at the machine. Everything about tokens here exists to make that
 * prompt appear as rarely as it honestly can: one grant per file, shared across
 * every ADK process on the machine, kept until the service rejects it.
 *
 * **Node only.** Reached from `fm-bridge.ts` and therefore from the `./vite` entry
 * point, never from a browser bundle — the browser cannot post to the service
 * itself, because it is a different origin and sends no CORS headers. That is the
 * whole reason the dev server proxies rather than handing the page an address. A
 * shipped web viewer app has no use for any of this: it calls FileMaker's own
 * `window.FileMaker.PerformScriptAsync`, which is inside the file and needs no grant.
 *
 * Deliberately raw: it performs the script it is given and returns what that script
 * exited with. It knows nothing about any envelope or wrapper, so what the dev
 * server proxies is FileMaker's own `PerformScriptAsync` and a call behaves the
 * same in a browser as it does in a web viewer.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
/**
 * The port FileMaker Pro serves Agent Access on.
 *
 * Fixed rather than discovered — there is no manifest left to read a port out of.
 * The override exists because the port is settable in FileMaker Pro, and a machine
 * that has moved it has no other way to say so.
 */
const DEFAULT_PORT = 19_080;
export const devServerPort = () => {
    const configured = Number(process.env.FM_DEV_SERVER_PORT);
    return Number.isInteger(configured) && configured > 0 && configured <= 65_535
        ? configured
        : DEFAULT_PORT;
};
/**
 * `127.0.0.1` literally, never `localhost`: that name can resolve to `::1` first on
 * a machine where the service only bound IPv4, and that failure reads as FileMaker
 * Pro not running.
 */
export const devServerAddress = () => `http://127.0.0.1:${devServerPort()}`;
/** How the grant prompt in FileMaker Pro names what is asking. */
const CLIENT_NAME = "ADK";
/**
 * Discovery answers off state FileMaker Pro already holds, so a slow answer is a
 * dead one. Kept well above a loopback round trip anyway, because Pro can be busy
 * with a modal of its own.
 */
const PROBE_TIMEOUT_MS = 10_000;
/**
 * The deadline the service applies to the script itself.
 *
 * A caller's own value wins over the environment, which wins over the default. The
 * argument exists so `adk script run --timeout` does not have to set a variable in
 * its own process to be heard.
 *
 * MEASURED, and the reason a large value buys less than it looks like: the service
 * answers the CALL after 60 seconds whatever this says. Raising it past 60000 only
 * moves when FileMaker stops the script — the HTTP request is already answered with
 * "started but did not finish", while the script runs on.
 *
 * Whole milliseconds, because both places the answer goes insist on an integer:
 * FileMaker drops a fractional `timeoutMs` in silence — as it does a quoted one —
 * and applies its own, and `AbortSignal.timeout` throws on one outright.
 */
const scriptTimeoutMs = (override) => {
    if (override !== undefined && Number.isFinite(override) && override > 0) {
        return Math.round(override);
    }
    const configured = Number(process.env.FM_DEV_SERVER_CALL_TIMEOUT_MS);
    return Number.isFinite(configured) && configured > 0
        ? Math.round(configured)
        : 60_000;
};
/**
 * Ours, deliberately longer than the script's own, so a script that ran too long is
 * reported by the side that knows why it stopped.
 */
const callTimeoutMs = (scriptMs) => scriptMs + 5_000;
/**
 * How long to wait on `authorize`, which does not answer until someone acts on the
 * prompt FileMaker Pro puts up. Long because the person it waits for has to notice
 * a window on a machine they may not be looking at.
 */
const authorizeTimeoutMs = () => {
    const configured = Number(process.env.FM_DEV_SERVER_AUTHORIZE_TIMEOUT_MS);
    return Number.isFinite(configured) && configured > 0 ? configured : 180_000;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FMP12_EXTENSION_REGEX = /\.fmp12$/i;
/** The service spells a name with `.fmp12` and `Get(FileName)` does not. */
const compareKey = (name) => name.replace(FMP12_EXTENSION_REGEX, "").toLowerCase();
const readJson = async (response) => {
    const payload = await response.json().catch(() => null);
    return typeof payload === "object" &&
        payload !== null &&
        !Array.isArray(payload)
        ? payload
        : null;
};
/** Why nothing could be reached at all — never about a file or a script. */
const unreachableReason = (error) => error instanceof Error && error.name === "TimeoutError"
    ? `FileMaker Pro's Agent Access at ${devServerAddress()} did not answer in time`
    : `nothing answered at ${devServerAddress()}, where FileMaker Pro answers with Agent Access on. Start FileMaker Pro, or set FM_DEV_SERVER_PORT if it is serving on another port (${error instanceof Error ? error.message : String(error)})`;
/**
 * Is this FileMaker Pro's Agent Access, and is it up?
 *
 * Separate from listing the files because the two failures need different words: a
 * port nothing is on means Pro is not running, and a port something *else* is on
 * means the port is taken — advice that would send someone to the wrong place if
 * both came back as "no files".
 */
export const pingDevServer = async () => {
    let response;
    try {
        response = await fetch(`${devServerAddress()}/fmp/ping`, {
            signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
    }
    catch (error) {
        return { ok: false, reason: unreachableReason(error) };
    }
    const payload = await readJson(response);
    if (!payload || payload.service !== "fmpro-dev") {
        return {
            ok: false,
            reason: `something other than FileMaker Pro's Agent Access answered at ${devServerAddress()}`,
        };
    }
    return {
        ok: true,
        schema: typeof payload.schema === "number" ? payload.schema : null,
    };
};
const isRecord = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
const MAX_PORT = 65_535;
/**
 * A `connection` object, or `undefined` when it is not one this client can trust.
 *
 * Strict on the port — an integer in range, never a numeric string — because the
 * port goes straight into an address the fm cli opens, and a guessed port is worse
 * than none: none leaves the address as it was.
 */
const toConnection = (value) => {
    if (!isRecord(value)) {
        return undefined;
    }
    const { host_type: hostType, port, transport } = value;
    if (typeof transport !== "string" ||
        transport === "" ||
        typeof hostType !== "string" ||
        hostType === "" ||
        typeof port !== "number" ||
        !Number.isInteger(port) ||
        port < 1 ||
        port > MAX_PORT) {
        return undefined;
    }
    return { hostType, port, transport };
};
const toEntry = (value) => {
    if (!isRecord(value)) {
        return null;
    }
    if (typeof value.filename !== "string" || value.filename === "") {
        return null;
    }
    const connection = value.connection === null ? null : toConnection(value.connection);
    return {
        name: value.filename,
        // `host` is `null` for an unshared file and absent on an older build; both
        // mean the same thing, which is that nothing else can reach this file.
        ...(typeof value.host === "string" && value.host !== ""
            ? { host: value.host }
            : {}),
        // A malformed `connection` costs only itself. Dropping the file over it would
        // make a file Pro has open look closed.
        ...(connection === undefined ? {} : { connection }),
    };
};
/**
 * Reads a listfiles body, or `null` when it is not an answer at all.
 *
 * Exported so the shapes FileMaker Pro has been seen to send can be pinned
 * without a service in front of them.
 */
export const parseOpenFilesListing = (payload) => {
    if (!isRecord(payload)) {
        return null;
    }
    const files = payload.files;
    // No `files` key is not an answer. `[]` is one, and means nothing is open.
    if (!Array.isArray(files)) {
        return null;
    }
    const newerShape = "https_tunneling" in payload ||
        files.some((file) => isRecord(file) && "connection" in file);
    return {
        files: files
            .map(toEntry)
            .filter((entry) => entry !== null),
        httpsTunneling: typeof payload.https_tunneling === "boolean"
            ? payload.https_tunneling
            : null,
        schema: typeof payload.schema === "number" ? payload.schema : null,
        shape: newerShape ? "connection" : "legacy",
    };
};
/**
 * The service's whole listing, or `null` if there is no service to ask.
 *
 * Needs no token: listing what is open is what a caller does *before* it can name
 * a file to be granted access to, so gating it would make the first grant
 * impossible to ask for.
 */
export const readOpenFilesListing = async () => {
    let response;
    try {
        response = await fetch(`${devServerAddress()}/fmp/listfiles`, {
            signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
    }
    catch {
        return null;
    }
    return parseOpenFilesListing(await readJson(response));
};
/**
 * Every open file the service lists, or `null` if there is no service to ask.
 *
 * Entries come back whole rather than as names: a caller deciding what address to
 * record for a file needs `host`, and the service is the only thing that knows it.
 */
export const listOpenFiles = async () => (await readOpenFilesListing())?.files ?? null;
/**
 * The one open file with this name.
 *
 * Two open files sharing a name make this REFUSE rather than pick. Guessing would
 * run scripts against a file the developer did not name, and the listing carries
 * nothing to break the tie.
 */
const matchOpenFile = (entries, fileName) => {
    const wanted = compareKey(fileName);
    const matches = entries.filter((entry) => compareKey(entry.name) === wanted);
    return matches.length === 1 ? matches[0] : undefined;
};
/**
 * The file to call, from one listing.
 *
 * With a name, the one open file that matches it. Without one, the only open file
 * there is — a project that named no file and has exactly one open has said enough.
 *
 * Never picks between two candidates, with or without a name: guessing would run a
 * script against a file the developer did not choose, and the listing carries
 * nothing to break the tie with.
 */
export const resolveChannel = async (fileName) => {
    const entries = await listOpenFiles();
    if (entries === null) {
        return { kind: "no_service" };
    }
    const matches = fileName === undefined
        ? entries
        : entries.filter((entry) => compareKey(entry.name) === compareKey(fileName));
    const only = matches.length === 1 ? matches[0] : undefined;
    if (only) {
        return { kind: "ok", channel: { name: only.name } };
    }
    return matches.length === 0
        ? { kind: "not_open", open: entries }
        : { kind: "ambiguous", matches };
};
/**
 * The channel for one named file, or `null`.
 *
 * Resolves only — it never asks for a grant, so a caller that just wants to know
 * whether a file is open (the doctor, most of all) does not put a prompt in front
 * of anyone. The grant is taken when a script is actually run, or by
 * `ensureFileGrant` when a caller would rather choose the moment.
 */
export const channelFor = async (fileName) => {
    const resolved = await resolveChannel(fileName);
    return resolved.kind === "ok" ? resolved.channel : null;
};
/**
 * The channel to use when the project did not name a file.
 *
 * Only when exactly one file is open, for the same reason `channelFor` refuses a
 * tie: picking one of several would silently run scripts somewhere the developer
 * did not choose.
 */
export const soleOpenChannel = async () => {
    const resolved = await resolveChannel();
    return resolved.kind === "ok" ? resolved.channel : null;
};
// ---------------------------------------------------------------------------
// Grants
// ---------------------------------------------------------------------------
/**
 * Where a granted token is kept between runs.
 *
 * On disk because the commands that need one — `adk typegen`, `adk doctor`, a
 * deploy — are each a process that lives for seconds. Held only in memory, every
 * one of them would put a fresh prompt in front of the user, and a tool that asks
 * permission on every invocation is a tool whose prompts stop being read.
 *
 * ONE ENTRY PER FILE IS SAFE because FileMaker holds many sessions at once and a
 * new grant does not revoke an older one. Were it the other way round, caching a
 * token per file would be a trap: working across two files would silently kill
 * each grant with the next, and every other call would land on a dead token.
 *
 * Losing what is stored here costs a prompt and nothing worse — FileMaker simply
 * issues another session. That is the whole risk budget of this file, and it is
 * why a store that cannot be written is swallowed rather than raised.
 */
const tokenStorePath = () => {
    const override = process.env.FM_DEV_SERVER_TOKEN_STORE;
    if (override) {
        return override;
    }
    const home = homedir();
    const root = process.platform === "win32"
        ? (process.env.APPDATA ?? join(home, "AppData", "Roaming"))
        : join(home, "Library", "Application Support");
    return join(root, "ADK", "dev-authorizations.json");
};
/** Tokens this process has, so the common case touches no disk at all. */
const granted = new Map();
/** Grants being asked for, so concurrent calls raise one prompt between them. */
const pending = new Map();
const readStore = async () => {
    let raw;
    try {
        raw = await readFile(tokenStorePath(), "utf8");
    }
    catch {
        return new Map();
    }
    let payload;
    try {
        payload = JSON.parse(raw);
    }
    catch {
        return new Map();
    }
    const record = payload;
    // A store written against another address holds tokens another service issued.
    // Reusing one would spend a round trip to be told `invalid_token`.
    if (!record || record.address !== devServerAddress()) {
        return new Map();
    }
    const tokens = record.tokens;
    if (typeof tokens !== "object" || tokens === null) {
        return new Map();
    }
    return new Map(Object.entries(tokens).filter((entry) => typeof entry[1] === "string"));
};
/**
 * Re-reads before writing so two ADK processes granted different files do not
 * erase each other. Still a read-modify-write and still losable under a true
 * simultaneous write; the cost of losing is one extra prompt, which is not worth a
 * lock file to avoid.
 */
const writeStore = async (change) => {
    const tokens = await readStore();
    change(tokens);
    const path = tokenStorePath();
    try {
        await mkdir(dirname(path), { mode: 0o700, recursive: true });
        await writeFile(path, JSON.stringify({
            address: devServerAddress(),
            schema: 1,
            tokens: Object.fromEntries(tokens),
        }), 
        // A token is a credential: readable by its owner and nobody else.
        { encoding: "utf8", mode: 0o600 });
    }
    catch {
        // A store that cannot be written costs a prompt per run, which is worse than
        // this call site can fix and not bad enough to fail the call over.
    }
};
const refusedReason = (response, payload, filename) => {
    const error = typeof payload?.error === "string" ? payload.error : null;
    // Only reached once the retry above has given up, which means the window did
    // not close — so something really is sitting on it, and the one thing that
    // does that for minutes at a time is a prompt nobody has answered.
    if (response.status === 409 || error === "authorization_in_progress") {
        return `FileMaker Pro is busy with another authorization and would not take a request for "${filename}". There is most likely a prompt open in FileMaker Pro: answer it, or dismiss it if it is stale, and run this again.`;
    }
    if (response.status === 403 || error === "denied") {
        return `FileMaker Pro refused ADK access to "${filename}". The prompt asking for it was declined — run this again to be asked once more.`;
    }
    return `FileMaker Pro would not grant ADK access to "${filename}": HTTP ${response.status}${error === null ? "" : ` (${error})`}`;
};
/**
 * MEASURED: the service takes one authorization at a time. For a short window
 * around any in-flight or just-finished one it answers `409` to every other
 * request — whoever is asking, and about whatever file. Two ADK processes started
 * together hit this, and so does a run that follows a prompt nobody answered.
 *
 * Short and bounded on purpose. It covers the window, which is under a second in
 * practice; it does not try to outwait a prompt a human is still looking at,
 * because there is no budget that reliably would and the message below says what
 * to do instead.
 */
const CONFLICT_ATTEMPTS = 8;
/** Overridable so a test can exercise the retry without waiting out the real one. */
const conflictDelayMs = () => {
    const configured = Number(process.env.FM_DEV_SERVER_AUTHORIZE_RETRY_MS);
    return Number.isFinite(configured) && configured > 0 ? configured : 750;
};
const isConflict = (response, payload) => response.status === 409 || payload?.error === "authorization_in_progress";
const askOnce = async (filename) => {
    let response;
    try {
        response = await fetch(`${devServerAddress()}/fmp/authorize`, {
            body: JSON.stringify({ client: CLIENT_NAME, files: [{ filename }] }),
            headers: { "content-type": "application/json" },
            method: "POST",
            signal: AbortSignal.timeout(authorizeTimeoutMs()),
        });
    }
    catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") {
            return `FileMaker Pro was asked to let ADK use "${filename}" and nothing answered within ${authorizeTimeoutMs()}ms. The request is granted from a prompt in FileMaker Pro — bring it to the front and answer it, then try again.`;
        }
        return unreachableReason(error);
    }
    return response;
};
const requestAuthorization = async (filename) => {
    for (let attempt = 0;; attempt++) {
        const asked = await askOnce(filename);
        if (typeof asked === "string") {
            return { ok: false, reason: asked };
        }
        const payload = await readJson(asked);
        const token = typeof payload?.token === "string" ? payload.token : null;
        if (asked.ok && token !== null) {
            return { fresh: true, ok: true, token };
        }
        if (!isConflict(asked, payload) || attempt >= CONFLICT_ATTEMPTS) {
            return { ok: false, reason: refusedReason(asked, payload, filename) };
        }
        await wait(conflictDelayMs());
    }
};
/**
 * FileMaker Pro grants a token without its prompt to a request carrying a [Full
 * Access] account's password. This module never holds a password, so a process
 * that can get such a grant some other way registers it here and is asked first.
 *
 * Everything a source cannot do falls back to the prompt rather than failing the
 * call, because the prompt is what worked before any source existed: a missing,
 * stale or refused password costs the user the window they would have seen
 * anyway, and nothing worse.
 */
let credentialedGrants = null;
export const setCredentialedGrantSource = (source) => {
    credentialedGrants = source;
};
const grantFromCredentials = async (filename, source) => {
    if (source === null) {
        return null;
    }
    for (let attempt = 0;; attempt++) {
        const answer = await source(filename).catch(() => ({ kind: "unavailable" }));
        if (answer.kind === "granted") {
            return answer;
        }
        // Past the bound, the prompt path gets its own retries and, if the window
        // still will not clear, says a prompt is probably open, which is the
        // message this case needs.
        if (answer.kind === "unavailable" || attempt >= CONFLICT_ATTEMPTS) {
            return null;
        }
        await wait(conflictDelayMs());
    }
};
/** The token for a file, from memory, from disk, or by asking for one. */
const tokenFor = async (filename, source = credentialedGrants) => {
    const key = compareKey(filename);
    const held = granted.get(key) ?? (await readStore()).get(key);
    if (held !== undefined) {
        granted.set(key, held);
        return { fresh: false, ok: true, token: held };
    }
    // One prompt per file even when several calls land at once: a second authorize
    // would put a second window in front of someone for a grant the first is
    // already asking for.
    const inFlight = pending.get(key);
    if (inFlight !== undefined) {
        return await inFlight;
    }
    const attempt = (async () => {
        const credentialed = await grantFromCredentials(filename, source);
        if (credentialed !== null) {
            const keys = new Set([key, ...credentialed.files.map(compareKey)]);
            for (const each of keys) {
                granted.set(each, credentialed.token);
            }
            await writeStore((tokens) => {
                for (const each of keys) {
                    tokens.set(each, credentialed.token);
                }
            });
            return { fresh: true, ok: true, token: credentialed.token };
        }
        const result = await requestAuthorization(filename);
        if (result.ok) {
            granted.set(key, result.token);
            await writeStore((tokens) => tokens.set(key, result.token));
        }
        return result;
    })().finally(() => pending.delete(key));
    pending.set(key, attempt);
    return await attempt;
};
/**
 * Drops `token` for a file, and only that token: another process may have stored
 * a working one since this one was read, and erasing it would cost a prompt to
 * get back what was already there.
 */
const forgetToken = async (filename, token) => {
    const key = compareKey(filename);
    if (granted.get(key) === token) {
        granted.delete(key);
    }
    await writeStore((tokens) => {
        if (tokens.get(key) === token) {
            tokens.delete(key);
        }
    });
};
// ---------------------------------------------------------------------------
// Calling a script
// ---------------------------------------------------------------------------
/** The service's own code for a path it does not serve. */
const UNKNOWN_COMMAND_RESULT = "25002";
/** …and for a path outside its service prefix entirely. */
const UNKNOWN_SERVICE_RESULT = "25003";
/**
 * Why a response arrived that was not JSON at all — which is never about the script.
 *
 * An unknown command means this build does not serve `fmfetch`, so the whole service
 * is unusable. An unknown service means something that is not FileMaker answered on
 * that address.
 */
const nonJsonReason = (response, name) => {
    const code = response.headers.get("x-fms-result");
    if (code === UNKNOWN_COMMAND_RESULT) {
        return `${name} is open in a FileMaker Pro build whose Agent Access does not run script calls`;
    }
    if (code === UNKNOWN_SERVICE_RESULT) {
        return `${devServerAddress()} answered but is not FileMaker Pro's Agent Access`;
    }
    return `${name} answered HTTP ${response.status} with something other than JSON, so the request never reached a script`;
};
/**
 * One attempt, with a token already in hand.
 *
 * Two properties of the endpoint shape this, both measured rather than documented:
 *
 *   - **The body must be JSON.** A form-encoded body is accepted with a `200` and
 *     its parameters are silently dropped, so the script would run with no
 *     parameter at all. That is why the content type is fixed rather than
 *     configurable.
 *   - **The result arrives inside the endpoint's own JSON envelope**, not as the
 *     body. Returning the body unread looks like it works while every result is one
 *     layer too deep.
 */
const postScriptCall = async (channel, scriptName, parameter, token, timeoutMs) => {
    const scriptMs = scriptTimeoutMs(timeoutMs);
    const ourDeadline = callTimeoutMs(scriptMs);
    let response;
    try {
        response = await fetch(`${devServerAddress()}/fmp/fmfetch`, {
            body: JSON.stringify({
                filename: channel.name,
                parameter,
                scriptName,
                timeoutMs: scriptMs,
            }),
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json",
            },
            method: "POST",
            signal: AbortSignal.timeout(ourDeadline),
        });
    }
    catch (error) {
        return {
            ok: false,
            reason: error instanceof Error && error.name === "TimeoutError"
                ? `${channel.name} did not answer within ${ourDeadline}ms — a paused script or an open dialog will do this, and can stop the file answering at all while one is up`
                : unreachableReason(error),
        };
    }
    const payload = await readJson(response);
    if (!payload) {
        return {
            ok: false,
            reason: nonJsonReason(response, channel.name),
            status: response.status,
        };
    }
    // Every response is parsed before its status is judged, because a non-2xx has
    // several unrelated meanings. The two grant rejections are handled by the
    // caller, which is the only place that can ask for another grant.
    //
    // A 403 has two meanings, told apart by the body alone (read from FileMaker
    // Pro's own service code; there is no header or code that differs):
    //   - `{"error":"forbidden"}`: the token is live but its grant does not cover the
    //     file. Pro ties a grant to the file's name AND the folder it was opened
    //     from, so closing a file and opening a same-named copy from elsewhere turns
    //     a working grant into this. It is about the grant, never about privileges.
    //   - `{"ok":false,"reason":"Script not permitted"}`: the privilege set of the
    //     account that opened the file hides the script. A new grant changes nothing.
    // A script failing once it has started still comes back in band, as a `200`
    // with `ok:false`, which the `reason` passthrough at the end reports.
    if (response.status === 401 || payload.error === "invalid_token") {
        return {
            grantRejected: true,
            ok: false,
            reason: `FileMaker Pro no longer accepts the access ADK was granted for ${channel.name}`,
            status: 401,
        };
    }
    if (response.status === 403 && payload.error === "forbidden") {
        return {
            grantRejected: true,
            ok: false,
            reason: `FileMaker Pro answered HTTP 403 "forbidden" for ${channel.name}: the access grant ADK sent does not cover the file open under that name. FileMaker Pro ties a grant to the folder a file was opened from, so a file of the same name opened from somewhere else needs a grant of its own`,
            status: 403,
        };
    }
    if (response.status === 404) {
        return {
            ok: false,
            reason: `${channel.name} has no script named "${scriptName}"`,
            status: 404,
        };
    }
    if (response.status === 403) {
        const said = typeof payload.reason === "string"
            ? payload.reason
            : typeof payload.error === "string"
                ? payload.error
                : null;
        return {
            ok: false,
            reason: `${channel.name} refused to run "${scriptName}" with HTTP 403${said === null ? "" : `: "${said}"`}${said === "Script not permitted"
                ? ". FileMaker Pro says this when the privilege set of the account that opened the file does not allow that script"
                : ""}`,
            status: 403,
        };
    }
    if (payload.ok !== true) {
        return {
            ok: false,
            reason: typeof payload.reason === "string"
                ? payload.reason
                : `${channel.name} refused the call with HTTP ${response.status}`,
            status: response.status,
        };
    }
    return {
        ok: true,
        result: typeof payload.result === "string" ? payload.result : "",
    };
};
/**
 * "A script is paused or a dialog is open", which FileMaker reports in the body of
 * a `200` rather than as a status. Matched on the text because that is the only
 * signal there is: no code, no header, and `ok:false` alone covers every other
 * in-band failure too.
 */
const BUSY_REASON = /is busy/i;
/**
 * MEASURED, and the reason this retry exists at all: for a moment after someone
 * answers the access prompt, FileMaker Pro is still dismissing it and answers the
 * very next call with its "busy" reason. Two separate runs against a live service
 * reproduced it, and both were clear again seconds later.
 *
 * So the call that RAISED the prompt is the one call most likely to be refused for
 * a reason that has nothing to do with it — a user grants access and their first
 * command fails, which reads as a broken file. Only retried after a fresh grant:
 * a script someone genuinely left paused is not going to clear in a second, and
 * hiding that behind retries would be worse than reporting it.
 */
const SETTLE_ATTEMPTS = 3;
const SETTLE_DELAY_MS = 400;
/**
 * Makes one call with the file's grant, and survives the two ways a grant goes
 * stale between calls.
 *
 * A rejected token is retried EXACTLY ONCE, and only after the stored one is
 * dropped. A grant outlives the process that asked for it, so the first call after
 * FileMaker Pro restarts, the grant is revoked, or a same-named file is opened
 * from another folder is expected to be turned down —
 * recovering silently is the difference between that being invisible and it looking
 * like the file broke. Twice is the cap because a second rejection is the service
 * refusing what it just issued, and retrying that only multiplies prompts.
 */
const callWithGrant = async (channel, post) => {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        const token = await tokenFor(channel.name);
        if (!token.ok) {
            return { ok: false, reason: token.reason };
        }
        last = await post(token.token);
        for (let settle = 0; token.fresh &&
            settle < SETTLE_ATTEMPTS &&
            !last.ok &&
            BUSY_REASON.test(last.reason ?? ""); settle++) {
            await wait(SETTLE_DELAY_MS);
            last = await post(token.token);
        }
        if (!("grantRejected" in last)) {
            return last;
        }
        await forgetToken(channel.name, token.token);
    }
    return last === null
        ? {
            ok: false,
            reason: `FileMaker Pro would not accept a new grant for ${channel.name}`,
            status: 401,
        }
        : { ok: false, reason: last.reason, status: last.status };
};
/**
 * Runs one script and returns its `Exit Script` result.
 *
 * `timeoutMs` is what FileMaker gives the script, not how long this waits: see
 * `scriptTimeoutMs` for why a value above 60000 does not buy a longer call.
 */
export const callScriptOnChannel = async (channel, scriptName, parameter, timeoutMs) => await callWithGrant(channel, (token) => postScriptCall(channel, scriptName, parameter, token, timeoutMs));
/**
 * One attempt, with a token already in hand.
 *
 * The request goes as an OBJECT under `requestJson`, which is what the endpoint
 * takes; JSON text there is a different request. Unlike `fmfetch`, a failure the
 * Data API itself reports is a `500` with `ok:false`, not a `200`, so the status
 * alone does not separate a refused call from a request that ran and failed: the
 * body does.
 */
const postDataApiCall = async (channel, request, token, timeoutMs) => {
    const requestMs = scriptTimeoutMs(timeoutMs);
    const ourDeadline = callTimeoutMs(requestMs);
    let response;
    try {
        response = await fetch(`${devServerAddress()}/fmp/ExecuteDataAPI`, {
            body: JSON.stringify({
                filename: channel.name,
                requestJson: request,
                timeoutMs: requestMs,
            }),
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json",
            },
            method: "POST",
            signal: AbortSignal.timeout(ourDeadline),
        });
    }
    catch (error) {
        return {
            ok: false,
            reason: error instanceof Error && error.name === "TimeoutError"
                ? `${channel.name} did not answer within ${ourDeadline}ms — a paused script or an open dialog will do this, and can stop the file answering at all while one is up`
                : unreachableReason(error),
        };
    }
    const payload = await readJson(response);
    if (!payload) {
        return {
            ok: false,
            reason: response.headers.get("x-fms-result") === UNKNOWN_COMMAND_RESULT
                ? `${channel.name} is open in a FileMaker Pro build whose Agent Access does not run Data API requests. Data API requests need FileMaker Pro 26.1.2 or later`
                : nonJsonReason(response, channel.name),
            status: response.status,
        };
    }
    if (response.status === 401 || payload.error === "invalid_token") {
        return {
            grantRejected: true,
            ok: false,
            reason: `FileMaker Pro no longer accepts the access ADK was granted for ${channel.name}`,
            status: 401,
        };
    }
    if (response.status === 403 && payload.error === "forbidden") {
        return {
            grantRejected: true,
            ok: false,
            reason: `FileMaker Pro answered HTTP 403 "forbidden" for ${channel.name}: the access grant ADK sent does not cover the file open under that name. FileMaker Pro ties a grant to the folder a file was opened from, so a file of the same name opened from somewhere else needs a grant of its own`,
            status: 403,
        };
    }
    if (payload.ok !== true) {
        const said = typeof payload.reason === "string"
            ? payload.reason
            : typeof payload.error === "string"
                ? payload.error
                : `${channel.name} refused the Data API request with HTTP ${response.status}`;
        return {
            ok: false,
            reason: said,
            status: response.status,
            ...(typeof payload.code === "number" ? { code: payload.code } : {}),
        };
    }
    return { ok: true, result: payload.result };
};
/**
 * Runs one Data API request in an open file, through FileMaker Pro's own
 * `ExecuteDataAPI` rather than a script the file has to carry.
 *
 * `timeoutMs` is what FileMaker gives the request, capped as `scriptTimeoutMs`
 * caps a script.
 */
export const executeDataApiOnChannel = async (channel, request, timeoutMs) => await callWithGrant(channel, (token) => postDataApiCall(channel, request, token, timeoutMs));
// ---------------------------------------------------------------------------
// Taking a grant ahead of time
//
// After the call code because it needs it: the only way to find out whether a
// grant still exists is to spend it on a call.
// ---------------------------------------------------------------------------
/**
 * A script no file is expected to have, so the answer is about the token and never
 * about a script. Named to be self-explanatory wherever FileMaker Pro shows it.
 */
const GRANT_CHECK_SCRIPT = "ADK access check — no script by this name";
/**
 * The deadline for the check. Nothing runs, so the only thing it waits for is the
 * service noticing the script is missing — but a file with a dialog up answers on
 * its own schedule, and this must not be what makes a command look hung.
 */
const GRANT_CHECK_TIMEOUT_MS = 10_000;
/**
 * Does FileMaker Pro still accept a grant ADK already had?
 *
 * A STORED TOKEN IS A CLAIM, NOT ACCESS. It outlives the process that earned it,
 * and FileMaker Pro quitting, the file closing, or the grant being revoked in Pro
 * all kill it without telling anybody — so the store says access once existed,
 * never that it exists now.
 *
 * The only thing that can tell them apart is a call that spends the token, which
 * is why this makes one. `fmfetch` for a script the file does not have is the
 * cheapest honest probe, measured against a live service: it runs nothing, raises
 * no prompt, and a dead token comes back `401` — or `403 forbidden` when the file
 * open under that name is not the one it was granted for — where a live one gets
 * the service's "script not found", or its "is busy", which is equally an answer
 * from a token that was accepted.
 */
const checkGrant = async (filename, token) => {
    const attempt = await postScriptCall({ name: filename }, GRANT_CHECK_SCRIPT, "", token, GRANT_CHECK_TIMEOUT_MS);
    if (attempt.ok) {
        // A file that really does have a script by that name. Still an answer from an
        // accepted token, which is the only question being asked.
        return "accepted";
    }
    if ("grantRejected" in attempt) {
        return "rejected";
    }
    // No status at all is the service not answering — a timeout or a closed socket.
    // Everything else answered, and answering at all took a token it accepted.
    return attempt.status === undefined ? "unanswered" : "accepted";
};
/**
 * Takes the grant for a file now rather than at the first call that needs one.
 *
 * The prompt is answered by hand in FileMaker Pro and a grant outlives the process
 * that earned it, so a caller that can pick its moment should pick one where
 * somebody is there to answer.
 *
 * REPORTS ONLY WHAT IT ESTABLISHED. A token that came out of the store is checked
 * against the file before this says access is held, and re-asked for if FileMaker
 * Pro has stopped honouring it — otherwise a caller that prints "already granted"
 * says it about a dead grant, and the prompt it thought it had avoided lands on
 * whatever runs next instead.
 *
 * `source`, when given, is asked in place of the registered one: credentials a
 * caller holds for this one request, which must not outlive it.
 */
export const ensureFileGrant = async (fileName, source) => {
    const entries = await listOpenFiles();
    if (entries === null) {
        return { kind: "no_service" };
    }
    const only = matchOpenFile(entries, fileName);
    if (only === undefined) {
        return { kind: "not_open" };
    }
    const stored = await tokenFor(only.name, source);
    if (!stored.ok) {
        return { kind: "refused", reason: stored.reason };
    }
    // A grant the service just issued needs no checking: it is as fresh as anything
    // this could go and confirm.
    if (stored.fresh) {
        return { kind: "granted" };
    }
    const check = await checkGrant(only.name, stored.token);
    if (check === "accepted") {
        return { kind: "held" };
    }
    if (check === "unanswered") {
        // It listed its open files a moment ago and has stopped answering since, so
        // nothing can be said about the grant — and nothing can be run either.
        return { kind: "no_service" };
    }
    await forgetToken(only.name, stored.token);
    const replacement = await tokenFor(only.name, source);
    if (!replacement.ok) {
        return { kind: "refused", reason: replacement.reason };
    }
    // Not fresh means another ADK process was granted one in the moment between, so
    // it is as unverified as the one just discarded — and as good a claim as this
    // can make without spending a second call on it.
    return { kind: replacement.fresh ? "granted" : "held" };
};
