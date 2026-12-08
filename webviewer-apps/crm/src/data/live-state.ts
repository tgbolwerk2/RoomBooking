/**
 * A live query's state in the shape the screens already use for loading,
 * error and retry. The error and the retry belong to the collection that
 * syncs the rows: a live query over memory cannot fail, the load behind it
 * can.
 */
export const liveState = <TData>(
  result: { data: TData | undefined; isError: boolean; isLoading: boolean },
  source: {
    utils: { lastError: unknown; refetch: () => Promise<unknown> };
  }
) => ({
  data: result.isLoading ? undefined : result.data,
  error: source.utils.lastError,
  isError: result.isError,
  isPending: result.isLoading,
  refetch: () => source.utils.refetch(),
});
