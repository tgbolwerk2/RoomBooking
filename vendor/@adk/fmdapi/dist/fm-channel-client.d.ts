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
export declare const devServerPort: () => number;
/**
 * `127.0.0.1` literally, never `localhost`: that name can resolve to `::1` first on
 * a machine where the service only bound IPv4, and that failure reads as FileMaker
 * Pro not running.
 */
export declare const devServerAddress: () => string;
/**
 * A file confirmed open, ready to be called.
 *
 * Carries only the name because the address no longer varies by file: every call
 * goes to the one service and names its file in the body. `name` is the service's
 * own spelling, which is what a call has to send back.
 */
export type FmChannel = {
    name: string;
};
/**
 * How FileMaker Pro reaches or serves one open file, as a newer build reports it.
 *
 * `transport` and `hostType` are kept as the service spells them, unknown values
 * included: "tcp"/"https" and "pro"/"server" are all that has been seen, and a
 * value this build does not know is still worth showing to whoever reads it.
 */
export type OpenFileConnection = {
    transport: string;
    port: number;
    hostType: string;
};
/**
 * One open file, as the service lists it.
 *
 * `host` is the fmnet host the file is served under, and its absence is the signal
 * that the file is not shared at all — so an entry carries both "this file is open"
 * and "this is how anything else could reach it".
 *
 * `connection` is three answers, not two: `null` is a newer build saying the file
 * is open and not shared, an object is where it is served, and ABSENT is a build
 * that does not say, or a `connection` this client could not read. Absent must
 * never be read as tcp on 5003 — that is exactly the guess that fails when HTTPS
 * tunneling has moved fmnet to another port.
 */
export type OpenFileEntry = {
    name: string;
    host?: string;
    connection?: OpenFileConnection | null;
};
/**
 * The whole listing, with what a newer build says about the application beside
 * the files.
 *
 * `shape` is decided by which fields are PRESENT, never by `schema`: the
 * connection fields arrived without a schema bump, so a number cannot say which
 * response this is.
 */
export type OpenFilesListing = {
    shape: "connection" | "legacy";
    schema: number | null;
    /** `null` when the build does not report it. */
    httpsTunneling: boolean | null;
    files: OpenFileEntry[];
};
export type DevServerPing = {
    ok: false;
    reason: string;
} | {
    ok: true;
    schema: null | number;
};
/**
 * Is this FileMaker Pro's Agent Access, and is it up?
 *
 * Separate from listing the files because the two failures need different words: a
 * port nothing is on means Pro is not running, and a port something *else* is on
 * means the port is taken — advice that would send someone to the wrong place if
 * both came back as "no files".
 */
export declare const pingDevServer: () => Promise<DevServerPing>;
/**
 * Reads a listfiles body, or `null` when it is not an answer at all.
 *
 * Exported so the shapes FileMaker Pro has been seen to send can be pinned
 * without a service in front of them.
 */
export declare const parseOpenFilesListing: (payload: unknown) => null | OpenFilesListing;
/**
 * The service's whole listing, or `null` if there is no service to ask.
 *
 * Needs no token: listing what is open is what a caller does *before* it can name
 * a file to be granted access to, so gating it would make the first grant
 * impossible to ask for.
 */
export declare const readOpenFilesListing: () => Promise<null | OpenFilesListing>;
/**
 * Every open file the service lists, or `null` if there is no service to ask.
 *
 * Entries come back whole rather than as names: a caller deciding what address to
 * record for a file needs `host`, and the service is the only thing that knows it.
 */
export declare const listOpenFiles: () => Promise<null | OpenFileEntry[]>;
/**
 * Which file a call should go to, or why that could not be decided.
 *
 * The four outcomes are kept apart because their remedies have nothing in common:
 * a service nobody answered needs Agent Access turned on, an unopened file needs
 * the user to open it, and a tie needs them to say which one they meant. Collapsing
 * those to "no channel" is what makes a caller report the wrong fix — so anything
 * that has a user to talk to should resolve through this rather than through
 * `channelFor`.
 */
export type ChannelResolution = {
    kind: "ambiguous";
    matches: OpenFileEntry[];
} | {
    kind: "no_service";
} | {
    kind: "not_open";
    open: OpenFileEntry[];
} | {
    kind: "ok";
    channel: FmChannel;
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
export declare const resolveChannel: (fileName?: string) => Promise<ChannelResolution>;
/**
 * The channel for one named file, or `null`.
 *
 * Resolves only — it never asks for a grant, so a caller that just wants to know
 * whether a file is open (the doctor, most of all) does not put a prompt in front
 * of anyone. The grant is taken when a script is actually run, or by
 * `ensureFileGrant` when a caller would rather choose the moment.
 */
export declare const channelFor: (fileName: string) => Promise<FmChannel | null>;
/**
 * The channel to use when the project did not name a file.
 *
 * Only when exactly one file is open, for the same reason `channelFor` refuses a
 * tie: picking one of several would silently run scripts somewhere the developer
 * did not choose.
 */
export declare const soleOpenChannel: () => Promise<FmChannel | null>;
/**
 * What a credential source made of one request for a grant.
 *
 * `files` is every file the token was issued for, in the service's spelling: a
 * source that asked for a whole solution at once gets one token for all of it,
 * and holding it under each name is what spares the next file its own request.
 * `busy` is the service's `409`, which clears on its own; `unavailable` is
 * everything else, and sends the request to the prompt as though no source had
 * been set.
 */
export type CredentialedGrant = {
    kind: "busy";
} | {
    kind: "granted";
    token: string;
    files: readonly string[];
} | {
    kind: "unavailable";
};
export type CredentialedGrantSource = (filename: string) => Promise<CredentialedGrant>;
export declare const setCredentialedGrantSource: (source: CredentialedGrantSource | null) => void;
/**
 * What asking for a grant established, with no token in it: a caller taking one
 * ahead of time wants to report the prompt, not to make a call with the result.
 */
export type GrantOutcome = {
    kind: "granted";
} | {
    kind: "held";
} | {
    kind: "no_service";
} | {
    kind: "not_open";
} | {
    kind: "refused";
    reason: string;
};
/** A call that never reached FileMaker, or that FileMaker refused. */
type ChannelFailure = {
    ok: false;
    reason: string;
    status?: number;
};
export type ChannelCall = ChannelFailure | {
    ok: true;
    result: string;
};
/**
 * Runs one script and returns its `Exit Script` result.
 *
 * `timeoutMs` is what FileMaker gives the script, not how long this waits: see
 * `scriptTimeoutMs` for why a value above 60000 does not buy a longer call.
 */
export declare const callScriptOnChannel: (channel: FmChannel, scriptName: string, parameter: string, timeoutMs?: number) => Promise<ChannelCall>;
/**
 * A Data API request's outcome. `result` is the Data API envelope itself
 * (`{ response, messages }`). `code` is the Data API's own number, which FileMaker
 * Pro 26.1.2 and later send with a failure and earlier builds leave out.
 */
export type DataApiCall = {
    ok: true;
    result: unknown;
} | {
    ok: false;
    reason: string;
    status?: number;
    code?: number;
};
/**
 * Runs one Data API request in an open file, through FileMaker Pro's own
 * `ExecuteDataAPI` rather than a script the file has to carry.
 *
 * `timeoutMs` is what FileMaker gives the request, capped as `scriptTimeoutMs`
 * caps a script.
 */
export declare const executeDataApiOnChannel: (channel: FmChannel, request: Record<string, unknown>, timeoutMs?: number) => Promise<DataApiCall>;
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
export declare const ensureFileGrant: (fileName: string, source?: CredentialedGrantSource) => Promise<GrantOutcome>;
export {};
