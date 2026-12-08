import { FileMakerError } from "./client-types.js";
function asNumber(input) {
    return typeof input === "string" ? Number.parseInt(input, 10) : input;
}
function DataApi(options) {
    if ("zodValidators" in options) {
        throw new Error("zodValidators is no longer supported. Use schema instead, or re-run the typegen command");
    }
    const schema = options.schema;
    const layout = options.layout;
    const { create, delete: _adapterDelete, find, findAll: adapterFindAll, get, list, listAll: adapterListAll, update, layoutMetadata, containerUpload, executeScript, ...otherMethods } = options.adapter;
    function normalizeListRequest(args) {
        const { batch, fetch, timeout, ...params } = args ?? {};
        if ("limit" in params && params.limit !== undefined) {
            Object.assign(params, { _limit: params.limit }).limit = undefined;
        }
        if ("offset" in params && params.offset !== undefined) {
            if (params.offset <= 1) {
                params.offset = undefined;
            }
            else {
                Object.assign(params, { _offset: params.offset }).offset = undefined;
            }
        }
        if ("sort" in params && params.sort !== undefined) {
            Object.assign(params, {
                _sort: Array.isArray(params.sort) ? params.sort : [params.sort],
            }).sort = undefined;
        }
        return {
            batch,
            fetch,
            params: params,
            timeout,
        };
    }
    function normalizeFindRequest(args) {
        const { batch, query: queryInput, ignoreEmptyResult = false, timeout, fetch, ...params } = args;
        const query = Array.isArray(queryInput) ? queryInput : [queryInput];
        if ("offset" in params &&
            params.offset !== undefined &&
            params.offset <= 1) {
            params.offset = undefined;
        }
        if ("sort" in params && params.sort !== undefined) {
            params.sort = Array.isArray(params.sort) ? params.sort : [params.sort];
        }
        if ("dateformats" in params && params.dateformats !== undefined) {
            let dateFormatValue;
            if (params.dateformats === "US") {
                dateFormatValue = 0;
            }
            else if (params.dateformats === "file_locale") {
                dateFormatValue = 1;
            }
            else if (params.dateformats === "ISO8601") {
                dateFormatValue = 2;
            }
            else {
                dateFormatValue = 0;
            }
            // @ts-expect-error FM wants a string, so this is fine
            params.dateformats = dateFormatValue.toString();
        }
        return {
            batch,
            fetch,
            ignoreEmptyResult,
            params: { ...params, query },
            timeout,
        };
    }
    async function _list(args) {
        const { batch, fetch, params, timeout } = normalizeListRequest(args);
        const result = await list({
            batch,
            layout,
            data: params,
            fetch,
            timeout,
        });
        if (result.dataInfo.foundCount > result.dataInfo.returnedCount &&
            args?.limit === undefined &&
            args?.offset === undefined) {
            // more records found than returned and the user didn't specify a limit or offset, so we should warn them
            console.warn(`🚨 @adk/fmdapi: Loaded only ${result.dataInfo.returnedCount} of the ${result.dataInfo.foundCount} records from your "${layout}" layout. Use the "listAll" method to automatically paginate through all records, or specify a "limit" and "offset" to handle pagination yourself.`);
        }
        return await runSchemaValidationAndTransform(schema, result);
    }
    async function listAll(args) {
        let runningData = [];
        const limit = args?.limit ?? 100;
        if (!Number.isFinite(limit) || limit < 1) {
            throw new Error('"limit" must be >= 1');
        }
        let offset = args?.offset ?? 1;
        if (adapterListAll) {
            const { batch, fetch, params, timeout } = normalizeListRequest({
                ...args,
                limit,
                offset,
            });
            const result = (await adapterListAll({
                batch,
                data: params,
                fetch,
                layout,
                timeout,
            }));
            return (await runSchemaValidationAndTransform(schema, result)).data;
        }
        while (true) {
            const data = await _list({
                ...args,
                offset,
                limit,
            });
            runningData = [...runningData, ...data.data];
            if (runningData.length >= data.dataInfo.foundCount) {
                break;
            }
            offset += limit;
        }
        return runningData;
    }
    /**
     * Create a new record in a given layout
     */
    async function _create(args) {
        const { batch, fetch, timeout, ...params } = args ?? {};
        return await create({
            batch,
            layout,
            data: params,
            fetch,
            timeout,
        });
    }
    /**
     * Get a single record by Internal RecordId
     */
    async function _get(args) {
        args.recordId = asNumber(args.recordId);
        const { batch, recordId, fetch, timeout, ...params } = args;
        const result = await get({
            batch,
            layout,
            data: { ...params, recordId },
            fetch,
            timeout,
        });
        return await runSchemaValidationAndTransform(schema, result);
    }
    /**
     * Update a single record by internal RecordId
     */
    async function _update(args) {
        args.recordId = asNumber(args.recordId);
        const { batch, recordId, fetch, timeout, ...params } = args;
        return await update({
            batch,
            layout,
            data: { ...params, recordId },
            fetch,
            timeout,
        });
    }
    /**
     * Delete a single record by internal RecordId
     */
    function deleteRecord(args) {
        args.recordId = asNumber(args.recordId);
        const { batch, recordId, fetch, timeout, ...params } = args;
        return _adapterDelete({
            batch,
            layout,
            data: { ...params, recordId },
            fetch,
            timeout,
        });
    }
    /**
     * Find records in a given layout
     */
    async function _find(args) {
        const { batch, fetch, ignoreEmptyResult, params, timeout } = normalizeFindRequest(args);
        const result = (await find({
            batch,
            data: params,
            layout,
            fetch,
            timeout,
        }).catch((e) => {
            if (ignoreEmptyResult &&
                e instanceof FileMakerError &&
                e.code === "401") {
                return {
                    data: [],
                    dataInfo: {
                        database: "",
                        layout,
                        table: "",
                        totalRecordCount: 0,
                        foundCount: 0,
                        returnedCount: 0,
                    },
                };
            }
            throw e;
        }));
        if (result.dataInfo.foundCount > result.dataInfo.returnedCount &&
            args?.limit === undefined &&
            args?.offset === undefined) {
            // more records found than returned and the user didn't specify a limit or offset
            console.warn(`🚨 @adk/fmdapi: Loaded only ${result.dataInfo.returnedCount} of the ${result.dataInfo.foundCount} records from your "${layout}" layout. Use the "findAll" method to automatically paginate through all records, or specify a "limit" and "offset" to handle pagination yourself.`);
        }
        return await runSchemaValidationAndTransform(schema, result);
    }
    /**
     * Helper method for `find`. Will only return the first result or throw error if there is more than 1 result.
     */
    async function findOne(args) {
        const result = await _find(args);
        if (result.data.length !== 1) {
            throw new Error(`${result.data.length} records found; expecting exactly 1`);
        }
        const transformedResult = await runSchemaValidationAndTransform(schema, result);
        if (!transformedResult.data[0]) {
            throw new Error("No data found");
        }
        return { ...transformedResult, data: transformedResult.data[0] };
    }
    /**
     * Helper method for `find`. Will only return the first result instead of an array.
     */
    async function findFirst(args) {
        const result = await _find(args);
        const transformedResult = await runSchemaValidationAndTransform(schema, result);
        if (!transformedResult.data[0]) {
            throw new Error("No data found");
        }
        return { ...transformedResult, data: transformedResult.data[0] };
    }
    /**
     * Helper method for `find`. Will return the first result or null if no results are found.
     */
    async function maybeFindFirst(args) {
        const result = await _find({ ...args, ignoreEmptyResult: true });
        const transformedResult = await runSchemaValidationAndTransform(schema, result);
        if (!transformedResult.data[0]) {
            return null;
        }
        return { ...transformedResult, data: transformedResult.data[0] };
    }
    /**
     * Helper method for `find` to page through all found results.
     * ⚠️ WARNING: Use with caution as this can be a slow operation with large datasets
     */
    async function findAll(args) {
        let runningData = [];
        const limit = args.limit ?? 100;
        if (!Number.isFinite(limit) || limit < 1) {
            throw new Error('"limit" must be >= 1');
        }
        let offset = args.offset ?? 1;
        if (adapterFindAll) {
            const { batch, fetch, params, timeout } = normalizeFindRequest({
                ...args,
                ignoreEmptyResult: true,
                limit,
                offset,
            });
            const result = (await adapterFindAll({
                batch,
                data: params,
                fetch,
                layout,
                timeout,
            }).catch((e) => {
                if (e instanceof FileMakerError && e.code === "401") {
                    return { data: [], dataInfo: { foundCount: 0, returnedCount: 0 } };
                }
                throw e;
            }));
            return (await runSchemaValidationAndTransform(schema, result)).data;
        }
        while (true) {
            const data = await _find({
                ...args,
                offset,
                limit,
                ignoreEmptyResult: true,
            });
            runningData = [...runningData, ...data.data];
            if (runningData.length === 0 ||
                runningData.length >= data.dataInfo.foundCount) {
                break;
            }
            offset += limit;
        }
        return runningData;
    }
    async function _layoutMetadata(args) {
        const { ...restArgs } = args ?? {};
        // Explicitly define the type for params based on FetchOptions
        const params = restArgs;
        return await layoutMetadata({
            batch: params.batch,
            layout,
            fetch: params.fetch,
            timeout: params.timeout,
        });
    }
    async function _containerUpload(args) {
        const { fetch, timeout, containerFieldRepetition, containerFieldName, ...data } = args;
        return await containerUpload({
            layout,
            data: {
                ...data,
                containerFieldName: containerFieldName,
                repetition: containerFieldRepetition,
            },
            fetch,
            timeout,
        });
    }
    async function runSchemaValidationAndTransform(schema, result) {
        const fieldDataIssues = [];
        const portalDataIssues = [];
        if (!schema) {
            return result;
        }
        const transformedData = [];
        for (const record of result.data) {
            let fieldResult = schema.fieldData["~standard"].validate(record.fieldData);
            if (fieldResult instanceof Promise) {
                fieldResult = await fieldResult;
            }
            if ("value" in fieldResult) {
                record.fieldData = fieldResult.value;
            }
            else {
                fieldDataIssues.push(...fieldResult.issues);
            }
            if (schema.portalData) {
                for (const [portalName, portalRecords] of Object.entries(record.portalData)) {
                    const portalValidator = schema.portalData[portalName]?.["~standard"];
                    if (!portalValidator) {
                        continue;
                    }
                    const validatedPortalRecords = [];
                    for (const portalRecord of portalRecords) {
                        let portalResult = portalValidator.validate(portalRecord);
                        if (portalResult instanceof Promise) {
                            portalResult = await portalResult;
                        }
                        if (portalResult && "value" in portalResult) {
                            validatedPortalRecords.push({
                                ...portalResult.value,
                                recordId: portalRecord.recordId,
                                modId: portalRecord.modId,
                            });
                        }
                        else {
                            portalDataIssues.push(...(portalResult?.issues ?? []));
                        }
                    }
                    // @ts-expect-error We know portalName is a valid key, but can't figure out the right assertions
                    record.portalData[portalName] = validatedPortalRecords;
                }
            }
            transformedData.push(record);
        }
        result.data = transformedData;
        if (fieldDataIssues.length > 0 || portalDataIssues.length > 0) {
            console.error(`🚨 @adk/fmdapi: Validation issues for layout "${layout}". Run the typegen command again to generate the latest field definitions from your layout.`, {
                fieldDataIssues,
                portalDataIssues,
            });
            throw new Error("Schema validation issues");
        }
        return result;
    }
    async function _executeScript(args) {
        return await executeScript({
            ...args,
            layout,
        });
    }
    return {
        ...otherMethods,
        layout: options.layout,
        list: _list,
        listAll,
        create: _create,
        get: _get,
        update: _update,
        delete: deleteRecord,
        find: _find,
        findOne,
        findFirst,
        maybeFindFirst,
        findAll,
        layoutMetadata: _layoutMetadata,
        containerUpload: _containerUpload,
        executeScript: _executeScript,
    };
}
export default DataApi;
export { DataApi };
