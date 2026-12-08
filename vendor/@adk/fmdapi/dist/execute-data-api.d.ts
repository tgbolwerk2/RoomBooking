/**
 * Runs one Data API request through the web viewer's own `ExecuteDataAPI` and
 * resolves with the response envelope. A request FileMaker accepted and rejected
 * is never retried: it already ran.
 */
export declare function executeDataApi(request: Record<string, unknown>): Promise<unknown>;
