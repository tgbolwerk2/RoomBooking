import { mockDevServer } from "./mock-dev-server";

const FIELD = String.fromCodePoint(31);
const ROW = String.fromCodePoint(30);

type SqlRows = (string | number)[][];

/** Rows, an error, or a function of the query that returns either. */
type SqlAnswer =
  | SqlRows
  | { error: string }
  | ((sql: string, params: (string | number)[]) => SqlRows | { error: string });

/**
 * Stand in for ADK's `ADK_execute_sql` script. Each rule pairs a pattern with
 * the rows a matching query returns; a query no rule matches fails the way a
 * SQL error does, so a test never passes on an answer it did not define.
 */
export const mockSql = (rules: [RegExp, SqlAnswer][]) => {
  const queries: string[] = [];
  mockDevServer.script("ADK_execute_sql", (param) => {
    const { params = [], sql } = JSON.parse(param) as {
      sql: string;
      params?: { value: string | number }[];
    };
    queries.push(sql);
    const rule = rules.find(([pattern]) => pattern.test(sql))?.[1];
    const answer =
      typeof rule === "function"
        ? rule(
            sql,
            params.map((entry) => entry.value)
          )
        : rule;
    if (!answer) {
      return { error: `? ERROR: no mock answer for ${sql}` };
    }
    if ("error" in answer) {
      return answer;
    }
    return {
      data: answer.map((row) => row.map(String).join(FIELD)).join(ROW),
    };
  });
  return queries;
};
