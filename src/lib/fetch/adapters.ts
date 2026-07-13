import { isWithinDays, parseFlexibleDate } from "../dates";
import type { JobSource } from "../constants";

export type RawJobResult = {
  source: JobSource;
  sourceJobId: string;
  title: string;
  companyName: string;
  url: string;
  state: string;
  city?: string | null;
  postedLabel: string;
  postedDate: Date | null;
  snippet?: string;
};

export type ValidatedJob = {
  source: JobSource;
  sourceJobId: string;
  title: string;
  companyName: string;
  url: string;
  state: string;
  city?: string | null;
  postedDate: Date;
  applicationMethod: "EASY_APPLY" | "ON_PLATFORM" | "EXTERNAL" | "UNKNOWN";
  pageStatus: "VALID" | "EXPIRED" | "UNAVAILABLE" | "INVALID" | "ERROR";
  pageValidationNote: string;
  applicationMethodDetectedHow: string;
};

export type SearchParams = {
  state: string;
  jobTitle: string;
  postingAgeDays: number;
  maxResults: number;
};

export interface JobSourceAdapter {
  source: JobSource;
  search(params: SearchParams): Promise<RawJobResult[]>;
  validateJobPage(raw: RawJobResult): Promise<ValidatedJob>;
}

/**
 * Deterministic mock data generator for Phase 1 demos / offline use.
 * Real connectors can replace these adapters without changing the filter pipeline.
 */
function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

const SAMPLE_COMPANIES = [
  "Summit Medical Group",
  "CareFirst Health LLC",
  "Apex Billing Partners Inc",
  "MedStaff Solutions", // staffing-like
  "Regional Hospital System",
  "Pacific Coast Clinics",
  "Horizon RCM Services",
  "Northstar Healthcare Corp",
  "Blue Ridge Physician Network",
  "Unity Health Associates",
  "Premier Staffing Group", // staffing-like
  "Lakeside Medical Center",
];

function makeAdapter(source: JobSource): JobSourceAdapter {
  return {
    source,
    async search(params) {
      const seed = hashStr(`${source}|${params.state}|${params.jobTitle}`);
      const count = Math.min(params.maxResults, 8 + (seed % 12));
      const results: RawJobResult[] = [];

      for (let i = 0; i < count; i++) {
        const company = SAMPLE_COMPANIES[(seed + i) % SAMPLE_COMPANIES.length];
        const daysAgo = (seed + i) % 5; // 0-4 days
        const jobId = `${source.toLowerCase()}-${params.state}-${seed.toString(16)}-${i}`;
        const postedLabel =
          daysAgo === 0
            ? "Today"
            : daysAgo === 1
              ? "1 day ago"
              : `${daysAgo} days ago`;

        let url = "";
        if (source === "INDEED") {
          url = `https://www.indeed.com/viewjob?jk=${jobId.replace(/[^a-f0-9]/gi, "").padEnd(16, "a").slice(0, 16)}&utm_source=test`;
        } else if (source === "ZIPRECRUITER") {
          url = `https://www.ziprecruiter.com/jobs/${jobId}?ref=share`;
        } else if (source === "SIMPLYHIRED") {
          url = `https://www.simplyhired.com/job/${jobId}`;
        } else {
          url = `https://www.glassdoor.com/job-listing/job.htm?jobListingId=${100000 + (seed % 900000) + i}`;
        }

        results.push({
          source,
          sourceJobId: jobId,
          title: params.jobTitle,
          companyName: company,
          url,
          state: params.state,
          city: null,
          postedLabel,
          postedDate: parseFlexibleDate(postedLabel),
          snippet: `${params.jobTitle} at ${company} in ${params.state}`,
        });
      }

      return results.filter((r) => {
        if (!r.postedDate) return false;
        return isWithinDays(r.postedDate, params.postingAgeDays);
      });
    },

    async validateJobPage(raw) {
      const h = hashStr(raw.sourceJobId + raw.url);

      // Simulate various page outcomes (~10% bad)
      const roll = h % 100;
      if (roll < 5) {
        return {
          ...baseValidated(raw),
          pageStatus: "EXPIRED",
          pageValidationNote: "Page shows job expired/removed",
          applicationMethod: "UNKNOWN",
          applicationMethodDetectedHow: "page_text",
          postedDate: raw.postedDate || new Date(),
        };
      }
      if (roll < 8) {
        return {
          ...baseValidated(raw),
          pageStatus: "UNAVAILABLE",
          pageValidationNote: "Page returned unavailable/error",
          applicationMethod: "UNKNOWN",
          applicationMethodDetectedHow: "http_status",
          postedDate: raw.postedDate || new Date(),
        };
      }
      if (roll < 10) {
        return {
          ...baseValidated(raw),
          pageStatus: "INVALID",
          pageValidationNote: "Not a job-detail page / missing title or company",
          applicationMethod: "UNKNOWN",
          applicationMethodDetectedHow: "dom_parse",
          postedDate: raw.postedDate || new Date(),
        };
      }

      // External apply simulation (~12%)
      const external = roll >= 10 && roll < 22;
      const method =
        source === "INDEED"
          ? external
            ? "EXTERNAL"
            : "EASY_APPLY"
          : external
            ? "EXTERNAL"
            : "ON_PLATFORM";

      if (!raw.postedDate || !isWithinDays(raw.postedDate, 3)) {
        return {
          ...baseValidated(raw),
          pageStatus: "EXPIRED",
          pageValidationNote: "Posting older than 3 days",
          applicationMethod: method,
          applicationMethodDetectedHow: "posted_date_parse",
          postedDate: raw.postedDate || new Date(),
        };
      }

      return {
        source: raw.source,
        sourceJobId: raw.sourceJobId,
        title: raw.title,
        companyName: raw.companyName,
        url: raw.url,
        state: raw.state,
        city: raw.city,
        postedDate: raw.postedDate,
        applicationMethod: method,
        pageStatus: "VALID",
        pageValidationNote: "Job detail page validated",
        applicationMethodDetectedHow:
          source === "INDEED"
            ? method === "EASY_APPLY"
              ? "indeed_easy_apply_button"
              : "employer_site_redirect"
            : method === "ON_PLATFORM"
              ? "on_platform_apply_button"
              : "external_redirect",
      };
    },
  };
}

function baseValidated(raw: RawJobResult): Omit<
  ValidatedJob,
  | "applicationMethod"
  | "pageStatus"
  | "pageValidationNote"
  | "applicationMethodDetectedHow"
  | "postedDate"
> {
  return {
    source: raw.source,
    sourceJobId: raw.sourceJobId,
    title: raw.title,
    companyName: raw.companyName,
    url: raw.url,
    state: raw.state,
    city: raw.city,
  };
}

export const indeedAdapter = makeAdapter("INDEED");
export const zipRecruiterAdapter = makeAdapter("ZIPRECRUITER");
export const simplyHiredAdapter = makeAdapter("SIMPLYHIRED");
export const glassdoorAdapter = makeAdapter("GLASSDOOR");

export const adapters: Record<JobSource, JobSourceAdapter> = {
  INDEED: indeedAdapter,
  ZIPRECRUITER: zipRecruiterAdapter,
  SIMPLYHIRED: simplyHiredAdapter,
  GLASSDOOR: glassdoorAdapter,
};

export function getAdapter(source: string): JobSourceAdapter {
  const a = adapters[source as JobSource];
  if (!a) throw new Error(`Unknown source: ${source}`);
  return a;
}
