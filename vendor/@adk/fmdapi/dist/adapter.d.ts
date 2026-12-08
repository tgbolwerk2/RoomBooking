import type { Adapter, BaseRequest, ContainerUploadOptions, CreateOptions, DeleteOptions, FindOptions, GetOptions, LayoutMetadataOptions, ListOptions, UpdateOptions } from "./adapter-core.js";
import type { CreateResponse, DeleteResponse, GetResponse, LayoutMetadataResponse, UpdateResponse } from "./client-types.js";
export type ExecuteScriptOptions = BaseRequest & {
    data: {
        script: string;
        scriptParam?: string;
    };
};
type DataApiAction = "read" | "metaData" | "create" | "update" | "delete" | "duplicate";
export interface WebViewerAdapterBatchOptions {
    enabled?: boolean;
    windowMs?: number;
    maxSize?: number;
}
export interface WebViewerAdapterContainerOptions {
    /** @default "ADK_container_upload" */
    scriptName?: string;
    /** @default 60000 */
    timeoutMs?: number;
    /** @default 20971520 (20 MiB) */
    maxFileBytes?: number;
}
export interface WebViewerAdapterOptions {
    /** The FileMaker script that runs each Data API request. */
    scriptName: string;
    /**
     * Make Data API requests through the web viewer's own
     * `FileMaker.ExecuteDataAPI` instead of performing `scriptName`. Needs FileMaker
     * Pro 26.1.2 or later and the web viewer's "Allow JavaScript to execute Data
     * API requests" option. `batch` does not apply: each request goes on its own.
     *
     * @default false
     */
    nativeDataApi?: boolean;
    batch?: boolean | WebViewerAdapterBatchOptions;
    pageSize?: number;
    container?: WebViewerAdapterContainerOptions;
}
/**
 * Thrown when the FileMaker container-upload script does not call back within
 * the configured timeout. The write may still complete in FileMaker after the
 * caller has given up, so the outcome is reported as unknown rather than failed.
 */
export declare class ContainerUploadTimeoutError extends Error {
    readonly scriptName: string;
    readonly timeoutMs: number;
    readonly outcome: "unknown";
    constructor(scriptName: string, timeoutMs: number);
}
export declare class WebViewerAdapter implements Adapter {
    protected scriptName: string;
    private readonly nativeDataApi;
    private readonly batchOptions;
    private readonly pageSize;
    private readonly containerOptions;
    private batchFlushInProgress;
    private batchRequestId;
    private batchTimer?;
    private readonly batchQueue;
    constructor(options: WebViewerAdapterOptions & {
        refreshToken?: boolean;
    });
    protected request: (params: {
        batch?: boolean;
        layout: string;
        body: object;
        action?: DataApiAction;
    }) => Promise<unknown>;
    /**
     * Native requests count as unbatched, which also makes `paginateAll` ask for one
     * page at a time: FileMaker runs Data API requests one after another however
     * they arrive, so concurrent pages buy nothing, and in order an empty page ends
     * the walk without asking for the rest.
     */
    private getBatchOptionsForRequest;
    private nextBatchId;
    private createScriptRequest;
    private handleDataApiResponse;
    private enqueueBatchRequest;
    private scheduleBatchFlush;
    private flushBatchQueue;
    private drainBatchQueue;
    private executeBatchRequests;
    private executeQueuedBatchRequests;
    private executeBatchPayload;
    private rejectQueuedBatchRequests;
    private paginateAll;
    list: (opts: ListOptions) => Promise<GetResponse>;
    listAll: (opts: ListOptions) => Promise<GetResponse>;
    get: (opts: GetOptions) => Promise<GetResponse>;
    find: (opts: FindOptions) => Promise<GetResponse>;
    findAll: (opts: FindOptions) => Promise<GetResponse>;
    create: (opts: CreateOptions) => Promise<CreateResponse>;
    update: (opts: UpdateOptions) => Promise<UpdateResponse>;
    delete: (opts: DeleteOptions) => Promise<DeleteResponse>;
    layoutMetadata: (opts: LayoutMetadataOptions) => Promise<LayoutMetadataResponse>;
    executeScript: () => Promise<never>;
    containerUpload: (opts: ContainerUploadOptions) => Promise<void>;
}
export {};
