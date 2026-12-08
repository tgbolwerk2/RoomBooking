import type { FileMakerError } from "@adk/fmdapi";
import { beforeEach, describe, expect, it } from "vitest";

import {
  ContactsLayout,
  PhoneNumbersLayout,
} from "@/config/schemas/filemaker/client";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import type { MockDataApi } from "@/test/mock-data-api";
import { mockDevServer } from "@/test/mock-dev-server";
import { layoutRecord } from "@/test/records";

const CONTACTS = "API_Contacts";
const PHONES = "API_Phone Numbers";

const contact = (first: string, last: string, company: string, key: string) =>
  layoutRecord(ZContacts, {
    Company: company,
    "First Name": first,
    Initial: last.slice(0, 1),
    "Last Name": last,
    PrimaryKey: key,
  });

let dataApi: MockDataApi;
let nextKey = 0;

beforeEach(() => {
  dataApi = mockDevServer.dataApi();
  nextKey = 0;
  dataApi.layout(
    CONTACTS,
    [
      contact("Ada", "Lovelace", "Analytical Engines", "C-1"),
      contact("Grace", "Hopper", "US Navy", "C-2"),
      contact("Alan", "Turing", "Bletchley Park", "C-3"),
    ],
    "Contacts",
    // FileMaker's auto-enter: a UUID key on every new record.
    () => {
      nextKey += 1;
      return layoutRecord(ZContacts, { PrimaryKey: `NEW-${nextKey}` });
    }
  );
  dataApi.layout(
    PHONES,
    [
      layoutRecord(ZPhoneNumbers, {
        ForeignKey: "C-2",
        Number: "555-0100",
        PrimaryKey: "P-1",
        Type: "Work",
      }),
    ],
    "Phone Numbers",
    () => layoutRecord(ZPhoneNumbers, { PrimaryKey: "P-NEW" })
  );
});

describe("generated CRM clients", () => {
  it("list contacts sorted by last name", async () => {
    const { data } = await ContactsLayout.list({
      sort: [{ fieldName: "Last Name", sortOrder: "ascend" }],
    });
    expect(data.map((record) => record.fieldData["Last Name"])).toEqual([
      "Hopper",
      "Lovelace",
      "Turing",
    ]);
  });

  it("find a contact's phone numbers by its key", async () => {
    const { data } = await PhoneNumbersLayout.find({
      query: { ForeignKey: "==C-2" },
    });
    expect(data[0]?.fieldData).toMatchObject({
      Number: "555-0100",
      Type: "Work",
    });
  });

  it("throw FileMaker error 401 when a find matches nothing", async () => {
    await expect(
      ContactsLayout.find({ query: { Company: "Nobody" } })
    ).rejects.toMatchObject({ code: "401" } satisfies Partial<FileMakerError>);
  });

  it("create a contact, then a phone number linked to it", async () => {
    const { recordId } = await ContactsLayout.create({
      fieldData: { "First Name": "Katherine", "Last Name": "Johnson" },
    });
    const created = await ContactsLayout.get({ recordId });
    const key = created.data[0]?.fieldData.PrimaryKey;
    expect(key).toBe("NEW-1");

    await PhoneNumbersLayout.create({
      fieldData: { ForeignKey: key, Number: "555-0199", Type: "Mobile" },
    });
    expect(dataApi.records(PHONES).at(-1)?.fieldData).toMatchObject({
      ForeignKey: "NEW-1",
      Type: "Mobile",
    });
  });

  it("batch one client's concurrent requests into one script call", async () => {
    await Promise.all([
      ContactsLayout.list({ limit: 1 }),
      ContactsLayout.get({ recordId: 2 }),
    ]);
    // Batching is per client: each generated layout client has its own adapter.
    expect(mockDevServer.callsTo("ADK_execute_data_api")).toHaveLength(1);
  });
});
