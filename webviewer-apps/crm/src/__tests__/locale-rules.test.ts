/**
 * Each language's own locale settings, read from locales/crm/<lang>/web.ts and
 * run through the real name, address and amount rules, so these cases check
 * the files a localized build ships.
 */
import { describe, expect, it } from "vitest";

import { addressLines } from "@/features/contact-methods/rules";
import { nameParts } from "@/features/contacts/api";
import {
  contactDisplayName,
  showsTitle,
} from "@/features/contacts/contact-name";
import { parseAmount } from "@/features/deals/deal-form-values";
import { fullName, nameInitials } from "@/lib/names";
import type { NameStyle } from "@/lib/names";

/** The settings a language's web.ts gives `locale`. */
interface Locale {
  addressFormat: Parameters<typeof addressLines>[1] & string;
  currency: string;
  honorific: string;
  nameOrder: NameStyle["order"];
  nameSeparator: string;
  tag: string;
  titlePosition: "none" | "title-after" | "title-before";
}

/** One language's `locale`, as its web.ts declares it. */
const localeOf = async (lang: string): Promise<Locale> =>
  (
    (await import(`../../../../locales/crm/${lang}/web.ts`)) as {
      locale: Locale;
    }
  ).locale;

const namesOf = (settings: Locale) => ({
  order: settings.nameOrder,
  separator: settings.nameSeparator,
});

const headingOf = (settings: Locale) => ({
  honorific: settings.honorific,
  names: namesOf(settings),
  titlePosition: settings.titlePosition,
});

const address = (fields: {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postal: string;
  country: string;
}) => ({
  "Address Line 1": fields.line1,
  "Address Line 2": fields.line2 ?? "",
  City: fields.city,
  Country: fields.country,
  "Postal Code": fields.postal,
  State: fields.state ?? "",
  Type: "Work",
});

describe("names in each language", () => {
  it("writes Japanese family name first, spaced, with 様 on the heading", async () => {
    const ja = await localeOf("ja");
    expect(fullName("健一", "田中", namesOf(ja))).toBe("田中 健一");
    expect(nameInitials("健一", "田中", namesOf(ja))).toBe("田健");
    expect(
      contactDisplayName(
        { "First Name": "健一", "Last Name": "田中", Title: "" },
        headingOf(ja)
      )
    ).toEqual({ after: " 様", before: "", name: "田中 健一" });
    // A company is not addressed as a person.
    expect(
      contactDisplayName({ Company: "株式会社ヤマテ" }, headingOf(ja))
    ).toEqual({ after: "", before: "", name: "株式会社ヤマテ" });
  });

  it("writes Korean names as one word with 님", async () => {
    const ko = await localeOf("ko");
    expect(fullName("서연", "김", namesOf(ko))).toBe("김서연");
    expect(
      contactDisplayName(
        { "First Name": "서연", "Last Name": "김", Title: "" },
        headingOf(ko)
      ).after
    ).toBe(" 님");
    expect(nameParts("김 서연", namesOf(ko))).toEqual({
      first: "서연",
      last: "김",
    });
  });

  it.each(["ja", "ko"])(
    "doesn't ask for or show a title in %s, so the honorific stays",
    async (lang) => {
      const settings = await localeOf(lang);
      expect(showsTitle(settings.titlePosition)).toBe(false);
      // A title stored before the switch, or typed in FileMaker, isn't shown.
      expect(
        contactDisplayName(
          { "First Name": "健一", "Last Name": "田中", Title: "Mr." },
          headingOf(settings)
        )
      ).toEqual({
        after: settings.honorific,
        before: "",
        name: fullName("健一", "田中", namesOf(settings)),
      });
    }
  );

  it.each(["de", "es", "fr", "it", "nl", "pt", "sv", "zh"])(
    "asks for a title in %s",
    async (lang) => {
      const settings = await localeOf(lang);
      expect(showsTitle(settings.titlePosition)).toBe(true);
    }
  );

  it("puts a Chinese title after the name", async () => {
    const zh = await localeOf("zh");
    expect(
      contactDisplayName(
        { "First Name": "建华", "Last Name": "刘", Title: "女士" },
        headingOf(zh)
      )
    ).toEqual({ after: "女士", before: "", name: "刘建华" });
  });

  it.each(["de", "es", "fr", "it", "nl", "pt", "sv"])(
    "keeps given name first, and titles before it, in %s",
    async (lang) => {
      const settings = await localeOf(lang);
      expect(fullName("Julia", "Hartmann", namesOf(settings))).toBe(
        "Julia Hartmann"
      );
      expect(
        contactDisplayName(
          { "First Name": "Julia", "Last Name": "Hartmann", Title: "Frau" },
          headingOf(settings)
        )
      ).toEqual({ after: "", before: "Frau", name: "Julia Hartmann" });
      expect(nameParts("julia hart", namesOf(settings))).toEqual({
        first: "julia",
        last: "hart",
      });
    }
  );
});

describe("addresses in each language", () => {
  const cases = {
    de: [
      address({
        city: "Hamburg",
        country: "Deutschland",
        line1: "Ballindamm 26",
        line2: "4. OG",
        postal: "20095",
        state: "Hamburg",
      }),
      ["Ballindamm 26", "4. OG", "20095 Hamburg", "Deutschland"],
    ],
    ja: [
      address({
        city: "千代田区",
        country: "日本",
        line1: "丸の内2-14-7",
        line2: "ヤマテビル 8階",
        postal: "100-0005",
        state: "東京都",
      }),
      ["〒100-0005", "東京都千代田区丸の内2-14-7", "ヤマテビル 8階", "日本"],
    ],
    ko: [
      address({
        city: "중구",
        country: "대한민국",
        line1: "청계천로 86",
        line2: "12층",
        postal: "04541",
        state: "서울특별시",
      }),
      ["서울특별시 중구 청계천로 86", "12층", "04541", "대한민국"],
    ],
    nl: [
      address({
        city: "Rotterdam",
        country: "Nederland",
        line1: "Coolsingel 63",
        postal: "3012 CK",
        state: "Zuid-Holland",
      }),
      ["Coolsingel 63", "3012 CK Rotterdam", "Nederland"],
    ],
    pt: [
      address({
        city: "São Paulo",
        country: "Brasil",
        line1: "Avenida Paulista, 1500",
        line2: "5º andar",
        postal: "01310-200",
        state: "SP",
      }),
      [
        "Avenida Paulista, 1500",
        "5º andar",
        "São Paulo – SP",
        "01310-200",
        "Brasil",
      ],
    ],
    sv: [
      address({
        city: "Göteborg",
        country: "Sverige",
        line1: "Östra Hamngatan 26",
        postal: "411 10",
        state: "Västra Götalands län",
      }),
      ["Östra Hamngatan 26", "411 10 Göteborg", "Sverige"],
    ],
    zh: [
      address({
        city: "上海市",
        country: "中国",
        line1: "浦东新区世纪大道1288号",
        line2: "衡远大厦18层",
        postal: "200122",
        state: "上海市",
      }),
      ["上海市浦东新区世纪大道1288号", "衡远大厦18层", "200122", "中国"],
    ],
  } as const;

  it.each(Object.entries(cases))(
    "lays out a %s sample address the way the country writes it",
    async (lang, [input, lines]) => {
      const settings = await localeOf(lang);
      expect(addressLines(input, settings.addressFormat)).toEqual(lines);
    }
  );
});

describe("deal amounts in each language", () => {
  const cases: Record<string, [string, number][]> = {
    de: [
      ["12.500,00", 12_500],
      ["12,50", 12.5],
      ["12.500,00 €", 12_500],
      ["12500", 12_500],
    ],
    es: [
      ["12 500,00", 12_500],
      ["12.500,00", 12_500],
    ],
    fr: [
      ["12 500,00", 12_500],
      ["12\u202F500,00", 12_500],
      ["12,5", 12.5],
    ],
    it: [["12.500,00", 12_500]],
    ja: [
      ["12,500", 12_500],
      ["￥12,500", 12_500],
      ["12500", 12_500],
    ],
    ko: [
      ["12,500.00", 12_500],
      ["₩12,500", 12_500],
    ],
    nl: [["€ 12.500,00", 12_500]],
    pt: [
      ["R$ 12.500,00", 12_500],
      ["12500", 12_500],
    ],
    sv: [
      ["12 500,00 kr", 12_500],
      ["12 500", 12_500],
    ],
    zh: [
      ["12,500.00", 12_500],
      ["¥12500", 12_500],
    ],
  };

  it.each(Object.entries(cases))(
    "reads amounts the way %s writes them",
    async (lang, amounts) => {
      const settings = await localeOf(lang);
      for (const [text, amount] of amounts) {
        expect(parseAmount(text, settings), text).toBe(amount);
      }
      expect(parseAmount("-5", settings)).toBeUndefined();
      expect(parseAmount("lots", settings)).toBeUndefined();
    }
  );
});

/** The two strings that count several things at once, from a language's web.ts. */
interface Counts {
  companies: {
    detail: { dealsSummary: (open: number, closed: number) => string };
  };
  sampleData: {
    loadedDescription: (
      contacts: number,
      deals: number,
      activities: number
    ) => string;
  };
}

const countsOf = async (lang: string): Promise<Counts> =>
  (
    (await import(`../../../../locales/crm/${lang}/web.ts`)) as {
      strings: Counts;
    }
  ).strings;

describe("counts in one sentence", () => {
  // Each count takes its own singular, whatever the count before it is.
  const cases: Record<string, { closedOne: string; dealOne: string }> = {
    de: { closedOne: "1 abgeschlossener Deal", dealOne: "1 Deal und" },
    es: {
      closedOne: "1\u00A0oportunidad cerrada",
      dealOne: "1\u00A0oportunidad y",
    },
    fr: { closedOne: "1 opportunité clôturée", dealOne: "1 opportunité et" },
    it: { closedOne: "1 trattativa chiusa", dealOne: "1 trattativa e" },
    nl: { closedOne: "1 afgesloten deal", dealOne: "1 deal en" },
    pt: { closedOne: "1 negócio fechado", dealOne: "1 negócio e" },
    sv: { closedOne: "1 avslutad affär", dealOne: "1 affär och" },
  };

  it.each(Object.entries(cases))(
    "agrees each count with its own number in %s",
    async (lang, { closedOne, dealOne }) => {
      const strings = await countsOf(lang);
      expect(strings.companies.detail.dealsSummary(3, 1)).toContain(closedOne);
      expect(strings.sampleData.loadedDescription(7, 1, 40)).toContain(dealOne);
    }
  );
});
