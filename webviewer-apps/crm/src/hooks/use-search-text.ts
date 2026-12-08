import { useEffect, useState } from "react";

import { useDebouncedValue } from "./use-debounced-value";

const SEARCH_DELAY = 300;

/**
 * Text typed into a search box, committed once typing pauses. The box answers
 * every keystroke while FileMaker is asked only for the settled text.
 *
 * @param committed The search currently applied, from the route.
 * @param commit Apply a new search; `undefined` clears it. Keep it stable.
 */
export const useSearchText = (
  committed: string | undefined,
  commit: (text: string | undefined) => void
) => {
  const [text, setText] = useState(committed ?? "");
  const settled = useDebouncedValue(text.trim(), SEARCH_DELAY);
  useEffect(() => {
    if ((committed ?? "") !== settled) {
      commit(settled || undefined);
    }
  }, [commit, committed, settled]);
  return [text, setText] as const;
};
