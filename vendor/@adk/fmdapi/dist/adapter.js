import { FileMakerError } from "./client-types.js";
import { executeDataApi } from "./execute-data-api.js";
import { fmFetch } from "./fm-fetch.js";
/**
 * Thrown when the FileMaker container-upload script does not call back within
 * the configured timeout. The write may still complete in FileMaker after the
 * caller has given up, so the outcome is reported as unknown rather than failed.
 */
export class ContainerUploadTimeoutError extends Error {
    scriptName;
    timeoutMs;
    outcome = "unknown";
    constructor(scriptName, timeoutMs) {
        super(`FileMaker script "${scriptName}" did not call back within ${timeoutMs}ms. The container upload may still be running in FileMaker; its outcome is unknown.`);
        this.name = "ContainerUploadTimeoutError";
        this.scriptName = scriptName;
        this.timeoutMs = timeoutMs;
    }
}
const DEFAULT_BATCH_WINDOW_MS = 8;
const DEFAULT_BATCH_MAX_SIZE = 20;
const DISABLED_BATCH_MAX_SIZE = 1;
const DEFAULT_PAGE_SIZE = 100;
const DEFAULT_CONTAINER_SCRIPT_NAME = "ADK_container_upload";
const DEFAULT_CONTAINER_TIMEOUT_MS = 60_000;
const DEFAULT_CONTAINER_MAX_FILE_BYTES = 20 * 1024 * 1024;
const CONTAINER_BASE64_CHUNK_SIZE = 0x80_00;
function normalizePositiveInteger(value, fallback) {
    if (value === undefined || !Number.isFinite(value) || value < 1) {
        return fallback;
    }
    return Math.trunc(value);
}
function resolveBatchOptions(batch) {
    if (batch === false ||
        (typeof batch === "object" && batch.enabled === false)) {
        return {
            maxSize: DISABLED_BATCH_MAX_SIZE,
            windowMs: 0,
        };
    }
    if (batch === undefined || batch === true) {
        return {
            maxSize: DEFAULT_BATCH_MAX_SIZE,
            windowMs: DEFAULT_BATCH_WINDOW_MS,
        };
    }
    return {
        maxSize: normalizePositiveInteger(batch.maxSize, DEFAULT_BATCH_MAX_SIZE),
        windowMs: Math.max(0, batch.windowMs ?? DEFAULT_BATCH_WINDOW_MS),
    };
}
function resolveContainerOptions(container) {
    return {
        maxFileBytes: container?.maxFileBytes ?? DEFAULT_CONTAINER_MAX_FILE_BYTES,
        scriptName: container?.scriptName ?? DEFAULT_CONTAINER_SCRIPT_NAME,
        timeoutMs: container?.timeoutMs ?? DEFAULT_CONTAINER_TIMEOUT_MS,
    };
}
async function withTimeout(promise, timeoutMs, onTimeout) {
    if (timeoutMs <= 0) {
        return await promise;
    }
    let timer;
    const timeout = new Promise((_resolve, reject) => {
        timer = setTimeout(() => reject(onTimeout()), timeoutMs);
    });
    try {
        return await Promise.race([promise, timeout]);
    }
    finally {
        clearTimeout(timer);
    }
}
async function blobToBase64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += CONTAINER_BASE64_CHUNK_SIZE) {
        binary += String.fromCharCode(...bytes.subarray(index, index + CONTAINER_BASE64_CHUNK_SIZE));
    }
    return btoa(binary);
}
function getContainerUploadFileName(file) {
    const fileName = file.name;
    const trimmedFileName = typeof fileName === "string" ? fileName.trim() : "";
    const extension = trimmedFileName.slice(trimmedFileName.lastIndexOf(".") + 1);
    if (trimmedFileName !== "" &&
        trimmedFileName.includes(".") &&
        extension !== "") {
        return trimmedFileName;
    }
    throw new Error(`Container upload requires a file name with an extension, received ${JSON.stringify(trimmedFileName)}. Pass a \`File\` rather than a bare \`Blob\`, or wrap it: \`new File([blob], "photo.png", { type: blob.type })\`.`);
}
function resolveContainerRepetition(repetition) {
    if (repetition === undefined) {
        return 1;
    }
    const value = typeof repetition === "string" ? Number(repetition) : repetition;
    if (!Number.isFinite(value) || value < 1) {
        throw new Error(`Container field repetition must be a positive number, received ${String(repetition)}`);
    }
    if (value > 1) {
        throw new Error(`Container field repetitions are not yet supported by the webviewer adapter (received repetition ${value}). Upload to repetition 1, or use a FileMaker script directly.`);
    }
    return 1;
}
function normalizeBody(body) {
    const { _limit, _offset, _sort, portalRanges, ...normalizedBody } = body;
    if (_offset !== undefined) {
        normalizedBody.offset = _offset;
    }
    if (_limit !== undefined) {
        normalizedBody.limit = _limit;
    }
    if (_sort !== undefined) {
        normalizedBody.sort = _sort;
    }
    // Execute FileMaker Data API takes one flat `offset.<portal>` / `limit.<portal>`
    // key per portal and rejects `portalRanges` itself as an unknown key.
    for (const [portal, range] of Object.entries((portalRanges ?? {}))) {
        if (range?.offset !== undefined) {
            normalizedBody[`offset.${portal}`] = range.offset;
        }
        if (range?.limit !== undefined) {
            normalizedBody[`limit.${portal}`] = range.limit;
        }
    }
    return normalizedBody;
}
function getPositiveInteger(value, fallback) {
    const numericValue = typeof value === "string" ? Number(value) : value;
    if (typeof numericValue !== "number" ||
        !Number.isFinite(numericValue) ||
        numericValue < 1) {
        return fallback;
    }
    return Math.trunc(numericValue);
}
function getRangeValue(body, keys, fallback) {
    const bodyRecord = body;
    for (const key of keys) {
        if (bodyRecord[key] !== undefined) {
            return getPositiveInteger(bodyRecord[key], fallback);
        }
    }
    return fallback;
}
function createPagedBody(body, limit, offset) {
    const pagedBody = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "limit" && key !== "offset"));
    pagedBody._limit = limit;
    pagedBody._offset = offset > 1 ? offset : undefined;
    return pagedBody;
}
export class WebViewerAdapter {
    scriptName;
    nativeDataApi;
    batchOptions;
    pageSize;
    containerOptions;
    batchFlushInProgress = false;
    batchRequestId = 0;
    batchTimer;
    batchQueue = [];
    constructor(options) {
        this.scriptName = options.scriptName;
        this.nativeDataApi = options.nativeDataApi === true;
        this.batchOptions = resolveBatchOptions(options.batch);
        this.pageSize = normalizePositiveInteger(options.pageSize, DEFAULT_PAGE_SIZE);
        this.containerOptions = resolveContainerOptions(options.container);
    }
    request = (params) => {
        const payload = this.createScriptRequest(params);
        if (this.nativeDataApi) {
            return executeDataApi(payload).then((response) => this.handleDataApiResponse(response));
        }
        const batchOptions = this.getBatchOptionsForRequest(params.batch);
        if (batchOptions.maxSize <= 1) {
            return this.executeBatchRequests([{ id: this.nextBatchId(), payload }]);
        }
        return this.enqueueBatchRequest(payload, batchOptions);
    };
    /**
     * Native requests count as unbatched, which also makes `paginateAll` ask for one
     * page at a time: FileMaker runs Data API requests one after another however
     * they arrive, so concurrent pages buy nothing, and in order an empty page ends
     * the walk without asking for the rest.
     */
    getBatchOptionsForRequest(batch) {
        if (batch === false || this.nativeDataApi) {
            return { maxSize: DISABLED_BATCH_MAX_SIZE, windowMs: 0 };
        }
        if (batch === true) {
            return this.batchOptions.maxSize <= 1
                ? {
                    maxSize: DEFAULT_BATCH_MAX_SIZE,
                    windowMs: DEFAULT_BATCH_WINDOW_MS,
                }
                : this.batchOptions;
        }
        return this.batchOptions;
    }
    nextBatchId() {
        const id = `batch-${this.batchRequestId}`;
        this.batchRequestId++;
        return id;
    }
    createScriptRequest(params) {
        const { action = "read", layout, body } = params;
        return {
            ...normalizeBody(body),
            action,
            layouts: layout,
            version: "vLatest",
        };
    }
    handleDataApiResponse(resp) {
        if (resp.messages?.[0].code !== "0") {
            throw new FileMakerError(resp?.messages?.[0].code ?? "500", `Filemaker Data API failed with (${resp.messages?.[0].code}): ${JSON.stringify(resp, null, 2)}`);
        }
        return resp.response;
    }
    enqueueBatchRequest(payload, batchOptions) {
        return new Promise((resolve, reject) => {
            this.batchQueue.push({
                id: this.nextBatchId(),
                payload,
                resolve,
                reject,
            });
            if (this.batchQueue.length >= batchOptions.maxSize) {
                this.flushBatchQueue(batchOptions.maxSize);
                return;
            }
            this.scheduleBatchFlush(batchOptions.windowMs, batchOptions.maxSize);
        });
    }
    scheduleBatchFlush(windowMs, maxSize) {
        if (this.batchTimer) {
            return;
        }
        this.batchTimer = setTimeout(() => {
            this.flushBatchQueue(maxSize);
        }, windowMs);
    }
    flushBatchQueue(maxSize) {
        if (this.batchTimer) {
            clearTimeout(this.batchTimer);
            this.batchTimer = undefined;
        }
        if (this.batchFlushInProgress) {
            return;
        }
        this.batchFlushInProgress = true;
        this.drainBatchQueue(maxSize)
            .finally(() => {
            this.batchFlushInProgress = false;
            if (this.batchQueue.length > 0) {
                this.flushBatchQueue(maxSize);
            }
        })
            .catch((error) => {
            this.rejectQueuedBatchRequests(error);
        });
    }
    async drainBatchQueue(maxSize) {
        while (this.batchQueue.length > 0) {
            const requests = this.batchQueue.splice(0, maxSize);
            await this.executeQueuedBatchRequests(requests);
        }
    }
    executeBatchRequests(requests) {
        return this.executeBatchPayload(requests).then((responsesById) => {
            const response = responsesById.get(requests[0]?.id);
            if (!response) {
                throw new Error(`FileMaker batch response missing result for ${requests[0]?.id}`);
            }
            return this.handleDataApiResponse(response);
        });
    }
    async executeQueuedBatchRequests(requests) {
        try {
            const responsesById = await this.executeBatchPayload(requests);
            for (const request of requests) {
                const response = responsesById.get(request.id);
                if (!response) {
                    request.reject(new Error(`FileMaker batch response missing result for ${request.id}`));
                    continue;
                }
                try {
                    request.resolve(this.handleDataApiResponse(response));
                }
                catch (error) {
                    request.reject(error);
                }
            }
        }
        catch (error) {
            for (const request of requests) {
                request.reject(error);
            }
        }
    }
    async executeBatchPayload(requests) {
        const resp = await fmFetch(this.scriptName, {
            requests: requests.map((request) => ({
                id: request.id,
                ...request.payload,
            })),
        });
        const responses = resp.responses;
        if (!Array.isArray(responses)) {
            throw new Error("FileMaker batch response must include a responses array");
        }
        return new Map(responses.map((response) => [response.id, response]));
    }
    rejectQueuedBatchRequests(error) {
        const queuedRequests = this.batchQueue.splice(0);
        for (const request of queuedRequests) {
            request.reject(error);
        }
    }
    async paginateAll(opts) {
        const { batch, data, layout } = opts;
        const limit = getRangeValue(data, ["_limit", "limit"], this.pageSize);
        const initialOffset = getRangeValue(data, ["_offset", "offset"], 1);
        const first = (await this.request({
            batch,
            body: createPagedBody(data, limit, initialOffset),
            layout,
        }));
        const records = [...(first.data ?? [])];
        const foundCount = getPositiveInteger(first.dataInfo?.foundCount, records.length);
        const targetCount = Math.max(0, foundCount - (initialOffset - 1));
        let nextOffset = initialOffset + limit;
        if (records.length >= targetCount) {
            return {
                ...first,
                data: records,
                dataInfo: {
                    ...first.dataInfo,
                    returnedCount: records.length,
                },
            };
        }
        const pageBatchSize = this.getBatchOptionsForRequest(batch).maxSize;
        while (records.length < targetCount) {
            const offsets = [];
            while (offsets.length < pageBatchSize &&
                records.length + offsets.length * limit < targetCount) {
                offsets.push(nextOffset);
                nextOffset += limit;
            }
            if (offsets.length === 0) {
                break;
            }
            const pages = (await Promise.all(offsets.map((offset) => this.request({
                batch,
                body: createPagedBody(data, limit, offset),
                layout,
            }))));
            const receivedCount = pages.reduce((sum, page) => sum + (page.data?.length ?? 0), 0);
            for (const page of pages) {
                records.push(...(page.data ?? []));
            }
            if (receivedCount === 0) {
                break;
            }
        }
        return {
            ...first,
            data: records,
            dataInfo: {
                ...first.dataInfo,
                returnedCount: records.length,
            },
        };
    }
    list = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            batch,
            body: data,
            layout,
        });
        return resp;
    };
    listAll = (opts) => {
        return this.paginateAll(opts);
    };
    get = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            batch,
            body: data,
            layout,
        });
        return resp;
    };
    find = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            batch,
            body: data,
            layout,
        });
        return resp;
    };
    findAll = (opts) => {
        return this.paginateAll(opts);
    };
    create = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            action: "create",
            batch,
            body: data,
            layout,
        });
        return resp;
    };
    update = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            action: "update",
            batch,
            layout,
            body: data,
        });
        return resp;
    };
    delete = async (opts) => {
        const { batch, data, layout } = opts;
        const resp = await this.request({
            action: "delete",
            batch,
            body: data,
            layout,
        });
        return resp;
    };
    layoutMetadata = async (opts) => {
        return (await this.request({
            action: "metaData",
            batch: opts.batch,
            layout: opts.layout,
            body: {},
        }));
    };
    executeScript = () => {
        throw new Error("the `executeScript` method is not supported in the webviewer adapter. Use the `fmFetch` or `callFMScript` functions from @adk/fmdapi instead.");
    };
    containerUpload = async (opts) => {
        const { containerFieldName, file, modId, recordId, repetition } = opts.data;
        const { maxFileBytes, scriptName, timeoutMs } = this.containerOptions;
        const resolvedTimeoutMs = opts.timeout ?? timeoutMs;
        const fileName = getContainerUploadFileName(file);
        const resolvedRepetition = resolveContainerRepetition(repetition);
        if (maxFileBytes > 0 && file.size > maxFileBytes) {
            throw new Error(`Container upload is ${file.size} bytes, which exceeds the webviewer adapter's limit of ${maxFileBytes} bytes. Raise the adapter's \`container.maxFileBytes\` option, or move the file with a FileMaker script step instead.`);
        }
        const payload = {
            base64: await blobToBase64(file),
            containerFieldName: containerFieldName,
            fileName,
            layout: opts.layout,
            recordId,
            repetition: resolvedRepetition,
        };
        if (modId !== undefined) {
            payload.modId = modId;
        }
        const resp = await withTimeout(fmFetch(scriptName, payload), resolvedTimeoutMs, () => new ContainerUploadTimeoutError(scriptName, resolvedTimeoutMs));
        this.handleDataApiResponse(resp);
    };
}
