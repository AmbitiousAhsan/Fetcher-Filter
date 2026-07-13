import { subDays } from "date-fns";
import { prisma } from "./db";
import type { CsvRow, ResultStatus } from "./constants";
import { RUNNING_DB_ACTIVE_DAYS } from "./constants";
import {
  normalizeCompanyName,
  normalizeJobTitle,
  normalizeJobLink,
  isValidUrl,
} from "./normalization";
import { parseFlexibleDate } from "./dates";
import { findCompanyMatch } from "./companies";

export type FilterInputRow = {
  date: string;
  companyName: string;
  jobTitle: string;
  jobLink: string;
  checkbox?: string;
  extraColumn?: string;
  source?: string | null;
  state?: string | null;
  sourceJobId?: string | null;
  applicationMethod?: string | null;
  pageStatus?: string | null;
  fromFetch?: boolean;
  rowNumber?: number;
};

export type FilterDecision = {
  resultStatus: ResultStatus;
  primaryReason: string;
  secondaryReasons: string[];
  matchedCompanyId: string | null;
  matchedList: string | null;
  matchConfidence: number | null;
  normalizedCompany: string;
  normalizedTitle: string;
  normalizedUrl: string;
  sourceJobId: string | null;
  parsedDate: Date | null;
  originalRow: FilterInputRow;
};

type BlockIndex = {
  staffingNormalized: Set<string>;
  staffingCompanyIds: Set<string>;
  closedNormalized: Set<string>;
  closedCompanyIds: Set<string>;
  hotNormalized: Set<string>;
  hotCompanyIds: Set<string>;
  runningNormalizedUrls: Set<string>;
  runningCompanyTitles: Set<string>; // normalizedCompany|normalizedTitle
  runningCompanyIds: Set<string>; // active company-level leads
  companyIdToNormalized: Map<string, string>;
};

async function buildBlockIndex(profileId: string): Promise<BlockIndex> {
  const staffing = await prisma.globalCompanyStatus.findMany({
    where: { status: "STAFFING_AGENCY", active: true },
    include: {
      company: { include: { aliases: true } },
    },
  });

  const staffingNormalized = new Set<string>();
  const staffingCompanyIds = new Set<string>();
  for (const s of staffing) {
    staffingCompanyIds.add(s.companyId);
    staffingNormalized.add(s.company.normalizedName);
    for (const a of s.company.aliases) {
      staffingNormalized.add(a.normalizedAlias);
    }
  }

  const profileStatuses = await prisma.profileCompanyStatus.findMany({
    where: {
      profileId,
      active: true,
      status: { in: ["CLOSED_CLIENT", "HOT_LEAD", "RUNNING"] },
    },
    include: {
      company: { include: { aliases: true } },
    },
  });

  const closedNormalized = new Set<string>();
  const closedCompanyIds = new Set<string>();
  const hotNormalized = new Set<string>();
  const hotCompanyIds = new Set<string>();
  const runningCompanyIds = new Set<string>();
  const companyIdToNormalized = new Map<string, string>();

  const cutoff = subDays(new Date(), RUNNING_DB_ACTIVE_DAYS);

  for (const ps of profileStatuses) {
    companyIdToNormalized.set(ps.companyId, ps.company.normalizedName);
    const names = [
      ps.company.normalizedName,
      ...ps.company.aliases.map((a) => a.normalizedAlias),
    ];

    if (ps.status === "CLOSED_CLIENT") {
      closedCompanyIds.add(ps.companyId);
      names.forEach((n) => closedNormalized.add(n));
    } else if (ps.status === "HOT_LEAD") {
      hotCompanyIds.add(ps.companyId);
      names.forEach((n) => hotNormalized.add(n));
    } else if (ps.status === "RUNNING") {
      // 60-day active window from recordDate (fallback: createdAt)
      const recordDate = ps.recordDate || ps.createdAt;
      if (recordDate >= cutoff) {
        runningCompanyIds.add(ps.companyId);
      }
    }
  }

  // Running jobs for URL / company+title dedupe
  const runningJobs = await prisma.job.findMany({
    where: {
      batchRecords: {
        some: {
          profileId,
          approved: true,
        },
      },
    },
    include: {
      batchRecords: {
        where: { profileId, approved: true },
        take: 1,
      },
    },
  });

  const runningNormalizedUrls = new Set<string>();
  const runningCompanyTitles = new Set<string>();

  for (const job of runningJobs) {
    // Check if within 60 days via postedDate or createdAt
    const d = job.postedDate || job.createdAt;
    if (d < cutoff) continue;
    if (job.normalizedUrl) runningNormalizedUrls.add(job.normalizedUrl);
    if (job.companyId) {
      const normCo =
        companyIdToNormalized.get(job.companyId) ||
        (
          await prisma.company.findUnique({ where: { id: job.companyId } })
        )?.normalizedName;
      if (normCo) {
        runningCompanyTitles.add(`${normCo}|${job.normalizedTitle}`);
      }
    }
  }

  // Also index running company statuses for company-level lead
  for (const id of runningCompanyIds) {
    const norm = companyIdToNormalized.get(id);
    if (norm) {
      // company-level lead marker via special key
      runningCompanyTitles.add(`${norm}|__COMPANY_LEAD__`);
    }
  }

  return {
    staffingNormalized,
    staffingCompanyIds,
    closedNormalized,
    closedCompanyIds,
    hotNormalized,
    hotCompanyIds,
    runningNormalizedUrls,
    runningCompanyTitles,
    runningCompanyIds,
    companyIdToNormalized,
  };
}

function csvRowToInput(row: CsvRow): FilterInputRow {
  return {
    date: row.date,
    companyName: row.companyName,
    jobTitle: row.jobTitle,
    jobLink: row.jobLink,
    checkbox: row.checkbox,
    extraColumn: row.extraColumn,
    source: "CSV",
    fromFetch: false,
    rowNumber: row.rowNumber,
  };
}

/**
 * Core filtering engine — shared by CSV uploads and fetched jobs.
 */
export async function filterRowsForProfile(
  profileId: string,
  rows: FilterInputRow[],
  opts?: { selectedSources?: string[] | null }
): Promise<FilterDecision[]> {
  const index = await buildBlockIndex(profileId);
  const decisions: FilterDecision[] = [];

  const batchSeenUrls = new Set<string>();
  const batchSeenCompanyLinks = new Set<string>();
  const batchSeenSourceJobIds = new Set<string>();
  const batchSeenCompanies = new Set<string>(); // company-level lead in batch

  for (const row of rows) {
    const secondary: string[] = [];
    const normalizedCompany = normalizeCompanyName(row.companyName || "");
    const normalizedTitle = normalizeJobTitle(row.jobTitle || "");
    const linkInfo = normalizeJobLink(row.jobLink || "");
    const parsedDate = parseFlexibleDate(row.date || "");

    // 1. Validate required fields
    if (
      !row.companyName?.trim() ||
      !row.jobTitle?.trim() ||
      !row.jobLink?.trim() ||
      !isValidUrl(row.jobLink) ||
      !parsedDate
    ) {
      decisions.push({
        resultStatus: "INVALID_ROW",
        primaryReason: !row.companyName?.trim()
          ? "Company name is empty"
          : !row.jobTitle?.trim()
            ? "Job title is empty"
            : !row.jobLink?.trim() || !isValidUrl(row.jobLink)
              ? "Job link is empty or malformed"
              : "Date cannot be parsed",
        secondaryReasons: secondary,
        matchedCompanyId: null,
        matchedList: null,
        matchConfidence: null,
        normalizedCompany,
        normalizedTitle,
        normalizedUrl: linkInfo.normalizedUrl,
        sourceJobId: linkInfo.sourceJobId || row.sourceJobId || null,
        parsedDate,
        originalRow: row,
      });
      continue;
    }

    // Company match (exact / alias / fuzzy)
    const match = await findCompanyMatch(row.companyName);
    let matchedCompanyId = match.companyId;
    let matchConfidence = match.confidence;
    let needsReview = match.type === "fuzzy";

    // Resolve effective normalized names including alias resolution
    const effectiveNormalized =
      match.type === "exact" || match.type === "alias"
        ? match.normalizedName
        : normalizedCompany;

    const push = (
      status: ResultStatus,
      reason: string,
      list: string | null = null
    ): FilterDecision => ({
      resultStatus: status,
      primaryReason: reason,
      secondaryReasons: secondary,
      matchedCompanyId,
      matchedList: list,
      matchConfidence,
      normalizedCompany: effectiveNormalized,
      normalizedTitle,
      normalizedUrl: linkInfo.normalizedUrl,
      sourceJobId: linkInfo.sourceJobId || row.sourceJobId || null,
      parsedDate,
      originalRow: row,
    });

    // 5. Global staffing agency (highest priority)
    if (
      index.staffingNormalized.has(effectiveNormalized) ||
      index.staffingNormalized.has(normalizedCompany) ||
      (matchedCompanyId && index.staffingCompanyIds.has(matchedCompanyId))
    ) {
      decisions.push(
        push(
          "BLOCKED_STAFFING_AGENCY",
          "Company is on the global staffing/recruitment agency list",
          "STAFFING_AGENCY"
        )
      );
      continue;
    }

    // Fuzzy staffing-ish names go to review, not auto-block
    if (needsReview && match.type === "fuzzy" && matchedCompanyId) {
      if (index.staffingCompanyIds.has(matchedCompanyId)) {
        decisions.push(
          push(
            "NEEDS_REVIEW",
            `Possible staffing agency match: ${match.canonicalName} (${Math.round((matchConfidence || 0) * 100)}%)`,
            "STAFFING_AGENCY"
          )
        );
        continue;
      }
    }

    // 6. Closed clients
    if (
      index.closedNormalized.has(effectiveNormalized) ||
      index.closedNormalized.has(normalizedCompany) ||
      (matchedCompanyId && index.closedCompanyIds.has(matchedCompanyId))
    ) {
      decisions.push(
        push(
          "BLOCKED_CLOSED_CLIENT",
          "Company is a closed client for this profile",
          "CLOSED_CLIENT"
        )
      );
      continue;
    }

    if (needsReview && matchedCompanyId && index.closedCompanyIds.has(matchedCompanyId)) {
      decisions.push(
        push(
          "NEEDS_REVIEW",
          `Possible closed-client match: ${match.canonicalName}`,
          "CLOSED_CLIENT"
        )
      );
      continue;
    }

    // 7. Hot leads
    if (
      index.hotNormalized.has(effectiveNormalized) ||
      index.hotNormalized.has(normalizedCompany) ||
      (matchedCompanyId && index.hotCompanyIds.has(matchedCompanyId))
    ) {
      decisions.push(
        push(
          "BLOCKED_HOT_LEAD",
          "Company is a hot lead for this profile",
          "HOT_LEAD"
        )
      );
      continue;
    }

    if (needsReview && matchedCompanyId && index.hotCompanyIds.has(matchedCompanyId)) {
      decisions.push(
        push(
          "NEEDS_REVIEW",
          `Possible hot-lead match: ${match.canonicalName}`,
          "HOT_LEAD"
        )
      );
      continue;
    }

    // 8. Running database
    const sourceJobId = linkInfo.sourceJobId || row.sourceJobId || null;
    if (linkInfo.normalizedUrl && index.runningNormalizedUrls.has(linkInfo.normalizedUrl)) {
      decisions.push(
        push(
          "DUPLICATE_RUNNING",
          "Same normalized job link already exists in the active running database",
          "RUNNING"
        )
      );
      continue;
    }

    const companyTitleKey = `${effectiveNormalized}|${normalizedTitle}`;
    if (index.runningCompanyTitles.has(companyTitleKey)) {
      decisions.push(
        push(
          "DUPLICATE_RUNNING",
          "Same company and job title exist in the active 60-day running database",
          "RUNNING"
        )
      );
      continue;
    }

    if (
      index.runningCompanyTitles.has(`${effectiveNormalized}|__COMPANY_LEAD__`) ||
      (matchedCompanyId && index.runningCompanyIds.has(matchedCompanyId))
    ) {
      decisions.push(
        push(
          "DUPLICATE_RUNNING",
          "Company already has an active lead for this profile",
          "RUNNING"
        )
      );
      continue;
    }

    // 9. Duplicates inside current batch
    if (linkInfo.normalizedUrl && batchSeenUrls.has(linkInfo.normalizedUrl)) {
      decisions.push(
        push(
          "DUPLICATE_BATCH",
          "Duplicate normalized job link within the current batch",
          null
        )
      );
      continue;
    }

    const companyLinkKey = `${effectiveNormalized}|${linkInfo.normalizedUrl}`;
    if (batchSeenCompanyLinks.has(companyLinkKey)) {
      decisions.push(
        push(
          "DUPLICATE_BATCH",
          "Same company and job link appear twice in the current batch",
          null
        )
      );
      continue;
    }

    if (sourceJobId && batchSeenSourceJobIds.has(`${row.source || "CSV"}:${sourceJobId}`)) {
      decisions.push(
        push(
          "DUPLICATE_BATCH",
          "Same source job ID appears twice in the current batch",
          null
        )
      );
      continue;
    }

    if (batchSeenCompanies.has(effectiveNormalized)) {
      // Company-level: only one active lead per company per batch unless manually approved later
      decisions.push(
        push(
          "DUPLICATE_BATCH",
          "Company already has a lead in the current batch (one active company-level lead per profile)",
          null
        )
      );
      continue;
    }

    // 10–11. Fetch-specific validation
    if (row.fromFetch) {
      if (
        opts?.selectedSources &&
        row.source &&
        !opts.selectedSources.includes(row.source)
      ) {
        decisions.push(
          push(
            "SOURCE_NOT_SELECTED",
            `Source ${row.source} was not included in the fetch plan`,
            null
          )
        );
        continue;
      }

      if (
        row.pageStatus === "EXPIRED" ||
        row.pageStatus === "UNAVAILABLE"
      ) {
        decisions.push(
          push(
            "EXPIRED_OR_UNAVAILABLE",
            "Job page is expired or unavailable",
            null
          )
        );
        continue;
      }

      if (row.pageStatus === "INVALID" || row.pageStatus === "ERROR") {
        decisions.push(
          push(
            row.pageStatus === "ERROR" ? "FETCH_ERROR" : "INVALID_JOB_PAGE",
            row.pageStatus === "ERROR"
              ? "Source request or parser failed"
              : "Page does not contain a usable job record",
            null
          )
        );
        continue;
      }

      if (row.applicationMethod === "EXTERNAL") {
        decisions.push(
          push(
            "EXTERNAL_APPLY",
            "Application redirects to an external company site",
            null
          )
        );
        continue;
      }

      if (row.pageStatus !== "VALID") {
        decisions.push(
          push(
            "INVALID_JOB_PAGE",
            "Job page was not successfully validated",
            null
          )
        );
        continue;
      }
    }

    // Fuzzy match without confirmed block → review
    if (needsReview) {
      decisions.push(
        push(
          "NEEDS_REVIEW",
          `Possible company match requiring review: ${match.canonicalName} (${Math.round((matchConfidence || 0) * 100)}% confidence)`,
          null
        )
      );
      // Still mark as seen so we don't flood duplicates
      if (linkInfo.normalizedUrl) batchSeenUrls.add(linkInfo.normalizedUrl);
      batchSeenCompanyLinks.add(companyLinkKey);
      if (sourceJobId) batchSeenSourceJobIds.add(`${row.source || "CSV"}:${sourceJobId}`);
      continue;
    }

    // 12. CLEAN
    if (linkInfo.normalizedUrl) batchSeenUrls.add(linkInfo.normalizedUrl);
    batchSeenCompanyLinks.add(companyLinkKey);
    if (sourceJobId) batchSeenSourceJobIds.add(`${row.source || "CSV"}:${sourceJobId}`);
    batchSeenCompanies.add(effectiveNormalized);

    decisions.push(push("CLEAN", "Eligible for the selected profile", null));
  }

  return decisions;
}

export function filterCsvRowsForProfile(profileId: string, rows: CsvRow[]) {
  return filterRowsForProfile(profileId, rows.map(csvRowToInput));
}
