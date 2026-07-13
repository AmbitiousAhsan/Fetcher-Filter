import { describe, it, expect } from "vitest";
import {
  normalizeCompanyName,
  normalizeJobTitle,
  normalizeJobLink,
  stringSimilarity,
  isValidUrl,
} from "../normalization";
import { parseFlexibleDate, isWithinDays } from "../dates";
import { buildPreview, detectColumnMapping } from "../csv";
import { subDays } from "date-fns";

describe("normalizeCompanyName", () => {
  it("lowercases, trims, collapses spaces", () => {
    expect(normalizeCompanyName("  ABC   Health  ")).toBe("abc health");
  });

  it("standardizes & and and", () => {
    expect(normalizeCompanyName("Smith & Jones")).toBe("smith and jones");
  });

  it("removes legal suffixes", () => {
    expect(normalizeCompanyName("ABC Health LLC")).toBe("abc health");
    expect(normalizeCompanyName("ABC Health Inc")).toBe("abc health");
    expect(normalizeCompanyName("ABC Health Corporation")).toBe("abc health");
  });

  it("matches LLC vs bare name", () => {
    expect(normalizeCompanyName("ABC Health LLC")).toBe(
      normalizeCompanyName("ABC Health")
    );
  });
});

describe("normalizeJobLink", () => {
  it("strips tracking params and extracts indeed jk", () => {
    const r = normalizeJobLink(
      "https://www.indeed.com/viewjob?jk=abc123def456&utm_source=share#section"
    );
    expect(r.normalizedUrl).toBe("https://www.indeed.com/viewjob?jk=abc123def456");
    expect(r.source).toBe("INDEED");
    expect(r.sourceJobId).toBe("abc123def456");
  });

  it("converts mobile indeed URLs", () => {
    const r = normalizeJobLink("https://m.indeed.com/viewjob?jk=abcdef0123456789");
    expect(r.normalizedUrl).toContain("www.indeed.com");
  });
});

describe("normalizeJobTitle", () => {
  it("normalizes titles", () => {
    expect(normalizeJobTitle("  Medical  Biller ")).toBe("medical biller");
  });
});

describe("stringSimilarity", () => {
  it("scores identical strings as 1", () => {
    expect(stringSimilarity("acme health", "acme health")).toBe(1);
  });

  it("scores related names highly", () => {
    expect(stringSimilarity("acme health", "acme heath")).toBeGreaterThan(0.8);
  });
});

describe("dates", () => {
  it("parses relative labels", () => {
    const now = new Date("2026-07-13T12:00:00Z");
    expect(parseFlexibleDate("Today", now)?.toISOString().slice(0, 10)).toBe(
      "2026-07-13"
    );
    expect(parseFlexibleDate("2 days ago", now)?.toISOString().slice(0, 10)).toBe(
      "2026-07-11"
    );
  });

  it("checks posting age window", () => {
    const now = new Date("2026-07-13");
    expect(isWithinDays(subDays(now, 2), 3, now)).toBe(true);
    expect(isWithinDays(subDays(now, 4), 3, now)).toBe(false);
  });
});

describe("csv import", () => {
  it("maps header variations", () => {
    const mapping = detectColumnMapping([
      "Posted Date",
      "Employer",
      "Position",
      "URL",
      "Flag",
      "Notes",
    ]);
    expect(mapping.date).toBe("Posted Date");
    expect(mapping.companyName).toBe("Employer");
    expect(mapping.jobTitle).toBe("Position");
    expect(mapping.jobLink).toBe("URL");
  });

  it("reports invalid rows with reasons", () => {
    const csv = `Date,Company Name,Job Title,Job Link,Checkbox,Extra Column
07/13/2026,Acme Health,Medical Biller,https://example.com/job/1,yes,note
07/13/2026,,Medical Biller,https://example.com/job/2,yes,note
not-a-date,Acme,Biller,https://example.com/job/3,,
07/13/2026,Acme Health,Medical Biller,https://example.com/job/1,yes,note
`;
    const preview = buildPreview(csv);
    expect(preview.validRows).toBe(1);
    expect(preview.errors.length).toBeGreaterThanOrEqual(2);
    expect(preview.errors.some((e) => e.reason.includes("Company name"))).toBe(true);
    expect(preview.errors.some((e) => e.reason.includes("duplicate") || e.reason.includes("Date"))).toBe(true);
  });

  it("validates URLs", () => {
    expect(isValidUrl("https://example.com/x")).toBe(true);
    expect(isValidUrl("not-a-url")).toBe(false);
  });
});
