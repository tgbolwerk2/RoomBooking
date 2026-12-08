/**
 * An in-memory stand-in for the `ADK_execute_data_api` FileMaker script.
 *
 * `WebViewerAdapter` sends `{ requests: [{ id, action, layouts, version, ...body }] }`
 * and expects `{ responses: [{ id, messages: [{ code, message }], response }] }`
 * back, with Data API response bodies inside. This implements enough of that
 * contract for list, find, get, create, update, delete and metaData, so that
 * generated layout clients can be tested against seeded records.
 */

export type FieldValues = Record<string, unknown>;

export interface MockRecord {
  fieldData: FieldValues;
  modId: string;
  portalData: Record<string, never>;
  recordId: string;
}

interface DataApiRequest {
  action?: "create" | "delete" | "metaData" | "read" | "update";
  fieldData?: FieldValues;
  id: string;
  layouts?: string;
  limit?: number | string;
  modId?: number | string;
  offset?: number | string;
  query?: Record<string, string | number | undefined>[];
  recordId?: number | string;
  sort?: { fieldName: string; sortOrder?: string }[];
  version?: string;
}

interface DataApiResponse {
  id: string;
  messages: { code: string; message: string }[];
  response: Record<string, unknown>;
}

const ok = (
  id: string,
  response: Record<string, unknown>
): DataApiResponse => ({
  id,
  messages: [{ code: "0", message: "OK" }],
  response,
});

const fail = (id: string, code: string, message: string): DataApiResponse => ({
  id,
  messages: [{ code, message }],
  response: {},
});

const toPositiveInteger = (value: unknown, fallback: number) => {
  const parsed = typeof value === "string" ? Number(value) : value;
  return typeof parsed === "number" && Number.isFinite(parsed) && parsed >= 1
    ? Math.trunc(parsed)
    : fallback;
};

const escapeRegex = (value: string) =>
  value.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/** An unescaped `*`: FileMaker's "zero or more characters". */
const WILDCARD = /(?<!\\)\*/u;
const ESCAPED = /\\(?<char>.)/gu;

/** Drop the backslashes that make find operators literal. */
const unescapeFind = (text: string) => text.replaceAll(ESCAPED, "$<char>");

/** A whole-field pattern for a criterion with wildcards. */
const wildcardPattern = (criterion: string) =>
  new RegExp(
    `^${criterion
      .split(WILDCARD)
      .map((part) => escapeRegex(unescapeFind(part)))
      .join(".*")}$`,
    "iu"
  );

const FM_DATE = /^(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{4})$/u;

/** A FileMaker `M/D/YYYY` date as a sortable number, or NaN. */
const dateValue = (text: string): number => {
  const groups = FM_DATE.exec(text.trim())?.groups;
  if (!groups) {
    return Number.NaN;
  }
  return (
    Number(groups.year) * 10_000 +
    Number(groups.month) * 100 +
    Number(groups.day)
  );
};

/** Dates compare as dates, everything else as numbers. */
const comparable = (text: string): number => {
  const date = dateValue(text);
  return Number.isNaN(date) ? Number(text) : date;
};

const RANGE = "...";

/**
 * FileMaker find semantics, approximated: `==x` matches the whole field (and
 * may use `*`), `*` alone matches any value and `=` alone an empty field, `*`
 * is otherwise a wildcard, `>`, `<`, `>=`, `<=` and `a...b` compare dates as
 * dates and the rest numerically, a backslash makes the next character
 * literal, a date matches that day, and a bare value matches a field that
 * begins with it, case-insensitively.
 */
export const matchesCriterion = (
  fieldValue: unknown,
  criterion: string
): boolean => {
  const haystack = String(fieldValue ?? "");
  if (criterion === "*") {
    return haystack !== "";
  }
  if (criterion === "=") {
    return haystack === "";
  }
  if (criterion.includes(RANGE)) {
    const [low = "", high = ""] = criterion.split(RANGE);
    const actual = comparable(haystack);
    return actual >= comparable(low) && actual <= comparable(high);
  }
  if (!Number.isNaN(dateValue(criterion))) {
    return dateValue(haystack) === dateValue(criterion);
  }
  if (criterion.startsWith("==")) {
    const exact = criterion.slice(2);
    return WILDCARD.test(exact)
      ? wildcardPattern(exact).test(haystack)
      : haystack.toLowerCase() === unescapeFind(exact).toLowerCase();
  }
  const comparison = /^(?<operator>>=|<=|>|<)(?<rawBound>.+)$/u.exec(criterion);
  if (comparison?.groups) {
    const { operator, rawBound } = comparison.groups;
    const bound = comparable(rawBound);
    const actual = comparable(haystack);
    if (Number.isNaN(bound) || Number.isNaN(actual)) {
      return false;
    }
    switch (operator) {
      case ">": {
        return actual > bound;
      }
      case "<": {
        return actual < bound;
      }
      case ">=": {
        return actual >= bound;
      }
      default: {
        return actual <= bound;
      }
    }
  }
  if (WILDCARD.test(criterion)) {
    return wildcardPattern(criterion).test(haystack);
  }
  return haystack
    .toLowerCase()
    .startsWith(unescapeFind(criterion).toLowerCase());
};

const matchesQuery = (
  record: MockRecord,
  query: Record<string, string | number | undefined>
) => {
  for (const [field, criterion] of Object.entries(query)) {
    if (field === "omit" || criterion === undefined || criterion === "") {
      continue;
    }
    if (!matchesCriterion(record.fieldData[field], String(criterion))) {
      return false;
    }
  }
  return true;
};

const compareValues = (left: unknown, right: unknown) => {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  if (!(Number.isNaN(leftNumber) || Number.isNaN(rightNumber))) {
    return leftNumber - rightNumber;
  }
  return String(left ?? "").localeCompare(String(right ?? ""));
};

/**
 * What FileMaker fills in on a new record, such as a UUID primary key or a
 * creation date. It sees the values sent and returns the ones to add.
 */
export type AutoEnter = (fieldData: FieldValues) => FieldValues;

/** What FileMaker does after a delete, such as a relationship's cascade. */
export type OnDelete = (record: MockRecord) => void;

/** One layout's records. A factory rather than a class: the file has one class. */
const createMockLayout = (
  name: string,
  table: string,
  autoEnter?: AutoEnter
) => {
  const records: MockRecord[] = [];
  let onDelete: OnDelete | undefined;
  let nextRecordId = 1;

  const insert = (fieldData: FieldValues, auto = false): MockRecord => {
    const record: MockRecord = {
      fieldData: {
        ...(auto && autoEnter ? autoEnter(fieldData) : {}),
        ...fieldData,
      },
      modId: "0",
      portalData: {},
      recordId: String(nextRecordId),
    };
    nextRecordId += 1;
    records.push(record);
    return record;
  };

  const layout = {
    all: (): MockRecord[] =>
      records.map((record) => ({
        ...record,
        fieldData: { ...record.fieldData },
      })),
    byRecordId: (recordId: unknown): MockRecord | undefined =>
      records.find((record) => record.recordId === String(recordId)),
    fieldNames: (): string[] => {
      const names = new Set<string>();
      for (const record of records) {
        for (const key of Object.keys(record.fieldData)) {
          names.add(key);
        }
      }
      return [...names];
    },
    insert,
    name,
    remove: (recordId: unknown): boolean => {
      const index = records.findIndex(
        (record) => record.recordId === String(recordId)
      );
      if (index === -1) {
        return false;
      }
      const [removed] = records.splice(index, 1);
      if (removed) {
        onDelete?.(removed);
      }
      return true;
    },
    /** Remove every record `matches` accepts, as a cascade delete would. */
    removeWhere: (matches: (record: MockRecord) => boolean) => {
      for (let index = records.length - 1; index >= 0; index -= 1) {
        const record = records[index];
        if (record && matches(record)) {
          records.splice(index, 1);
          onDelete?.(record);
        }
      }
    },
    restore: (saved: { nextRecordId: number; records: MockRecord[] }) => {
      records.splice(0, records.length, ...saved.records);
      ({ nextRecordId } = saved);
    },
    seed: (rows: FieldValues[]) => {
      for (const row of rows) {
        insert(row);
      }
      return layout;
    },
    /** A copy of every record, for undoing a failed transaction. */
    snapshot: () => ({
      nextRecordId,
      records: records.map((record) => structuredClone(record)),
    }),
    table,
    /** Run `handler` after each record is deleted. */
    whenDeleted: (handler: OnDelete) => {
      onDelete = handler;
      return layout;
    },
  };
  return layout;
};

type MockLayout = ReturnType<typeof createMockLayout>;

const toPage = (
  data: MockRecord[],
  layout: MockLayout,
  foundCount: number,
  totalRecordCount: number
) => ({
  data,
  dataInfo: {
    database: "CRM",
    foundCount,
    layout: layout.name,
    returnedCount: data.length,
    table: layout.table,
    totalRecordCount,
  },
});

export class MockDataApi {
  readonly requests: DataApiRequest[] = [];

  private readonly layouts = new Map<string, MockLayout>();

  private readonly failures = new Map<
    string,
    { code: number; message: string; after: number }
  >();

  /**
   * Refuse the next write of this kind, as FileMaker would with error `code`
   * and `message`; with `after`, let that many through first.
   */
  failNext(
    action: "create" | "delete" | "update",
    message: string,
    { after = 0, code = 500 }: { after?: number; code?: number } = {}
  ): this {
    this.failures.set(action, { after, code, message });
    return this;
  }

  /**
   * The refusal `failNext` queued for this kind of write, once it is due. The
   * mock `Save CRM Changes` script asks before each change it applies.
   */
  takeFailure(action: string): { code: number; message: string } | undefined {
    const failure = this.failures.get(action);
    if (!failure) {
      return undefined;
    }
    if (failure.after > 0) {
      failure.after -= 1;
      return undefined;
    }
    this.failures.delete(action);
    return { code: failure.code, message: failure.message };
  }

  /** Every layout's records as they are now; `restore` puts them back. */
  snapshot() {
    return new Map(
      [...this.layouts].map(([name, layout]) => [name, layout.snapshot()])
    );
  }

  restore(saved: ReturnType<MockDataApi["snapshot"]>) {
    for (const [name, records] of saved) {
      this.layouts.get(name)?.restore(records);
    }
  }

  /**
   * Declare a layout and seed its records. The table defaults to the layout
   * name; `autoEnter` runs on records created through the Data API only.
   */
  layout(
    name: string,
    rows: FieldValues[] = [],
    table = name,
    autoEnter?: AutoEnter
  ): MockLayout {
    const layout =
      this.layouts.get(name) ?? createMockLayout(name, table, autoEnter);
    this.layouts.set(name, layout);
    return layout.seed(rows);
  }

  /** Current records of a layout, for assertions after writes. */
  records(layoutName: string): MockRecord[] {
    return this.layouts.get(layoutName)?.all() ?? [];
  }

  /** Every Data API request of one action, for asserting what was sent. */
  requestsFor(layoutName: string, action: DataApiRequest["action"] = "read") {
    return this.requests.filter(
      (request) =>
        request.layouts === layoutName && (request.action ?? "read") === action
    );
  }

  /** What the FileMaker script does with its parameter. */
  execute(param: string): { responses: DataApiResponse[] } {
    const payload = JSON.parse(param) as { requests?: DataApiRequest[] };
    const requests = Array.isArray(payload.requests) ? payload.requests : [];
    this.requests.push(...requests);
    return { responses: requests.map((request) => this.respond(request)) };
  }

  private respond(request: DataApiRequest): DataApiResponse {
    const layout = request.layouts
      ? this.layouts.get(request.layouts)
      : undefined;
    if (!layout) {
      return fail(
        request.id,
        "105",
        `Layout is missing: ${request.layouts ?? "(none)"}`
      );
    }
    const failure = this.takeFailure(request.action ?? "read");
    if (failure) {
      return fail(request.id, String(failure.code), failure.message);
    }
    switch (request.action ?? "read") {
      case "read": {
        return MockDataApi.read(request, layout);
      }
      case "create": {
        const record = layout.insert(request.fieldData ?? {}, true);
        return ok(request.id, {
          modId: record.modId,
          recordId: record.recordId,
        });
      }
      case "update": {
        const record = layout.byRecordId(request.recordId);
        if (!record) {
          return fail(request.id, "101", "Record is missing");
        }
        Object.assign(record.fieldData, request.fieldData ?? {});
        record.modId = String(Number(record.modId) + 1);
        return ok(request.id, { modId: record.modId });
      }
      case "delete": {
        return layout.remove(request.recordId)
          ? ok(request.id, {})
          : fail(request.id, "101", "Record is missing");
      }
      case "metaData": {
        return ok(request.id, {
          fieldMetaData: layout.fieldNames().map((name) => ({
            autoEnter: false,
            displayType: "editText",
            fourDigitYear: false,
            global: false,
            maxRepeat: 1,
            name,
            notEmpty: false,
            numeric: false,
            repetitionEnd: 1,
            repetitionStart: 1,
            result: "text",
            timeOfDay: false,
            type: "normal",
          })),
          portalMetaData: {},
        });
      }
      default: {
        return fail(
          request.id,
          "3",
          `Unsupported action ${String(request.action)}`
        );
      }
    }
  }

  private static read(
    request: DataApiRequest,
    layout: MockLayout
  ): DataApiResponse {
    if (request.recordId !== undefined) {
      const record = layout.byRecordId(request.recordId);
      return record
        ? ok(request.id, toPage([record], layout, 1, 1))
        : fail(request.id, "101", "Record is missing");
    }
    let found = layout.all();
    if (Array.isArray(request.query) && request.query.length > 0) {
      const includes = request.query.filter((query) => query.omit !== "true");
      const omits = request.query.filter((query) => query.omit === "true");
      found = found.filter((record) => {
        const included =
          includes.length === 0 ||
          includes.some((query) => matchesQuery(record, query));
        const omitted = omits.some((query) => matchesQuery(record, query));
        return included && !omitted;
      });
      if (found.length === 0) {
        return fail(request.id, "401", "No records match the request");
      }
    }
    for (const sort of (request.sort ?? []).toReversed()) {
      const direction = sort.sortOrder === "descend" ? -1 : 1;
      found.sort(
        (left, right) =>
          direction *
          compareValues(
            left.fieldData[sort.fieldName],
            right.fieldData[sort.fieldName]
          )
      );
    }
    const offset = toPositiveInteger(request.offset, 1);
    const limit = toPositiveInteger(request.limit, 100);
    const pageRecords = found.slice(offset - 1, offset - 1 + limit);
    return ok(
      request.id,
      toPage(pageRecords, layout, found.length, layout.all().length)
    );
  }
}

export const createMockDataApi = () => new MockDataApi();
