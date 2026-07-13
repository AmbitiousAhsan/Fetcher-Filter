import { prisma } from "./db";
import type { FilterDecision, FilterInputRow } from "./filtering";
import { filterRowsForProfile } from "./filtering";
import { findOrCreateCompany } from "./companies";
import {
  normalizeJobTitle,
  normalizeJobLink,
} from "./normalization";
import { rowsToCsv } from "./csv";
import { formatDisplayDate } from "./dates";
import { writeAudit } from "./audit";

export async function createFreshBatch(opts: {
  profileId: string;
  filename: string;
  rows: FilterInputRow[];
  userId: string | null;
  type?: "FRESH_UPLOAD" | "FETCH";
}) {
  const batch = await prisma.batch.create({
    data: {
      type: opts.type || "FRESH_UPLOAD",
      profileId: opts.profileId,
      status: "PENDING",
      listType: "FRESH",
      importMode: "ADD",
      sourceFilename: opts.filename,
      createdById: opts.userId,
    },
  });

  // Store raw records as unfiltered first
  for (const row of opts.rows) {
    await prisma.batchRecord.create({
      data: {
        batchId: batch.id,
        profileId: opts.profileId,
        originalRowJson: JSON.stringify(row),
        resultStatus: null,
      },
    });
  }

  await writeAudit({
    userId: opts.userId,
    action: "FRESH_BATCH_CREATE",
    entityType: "Batch",
    entityId: batch.id,
    details: { profileId: opts.profileId, rows: opts.rows.length },
  });

  return batch;
}

export async function runFilterOnBatch(
  batchId: string,
  opts?: { selectedSources?: string[] | null; userId?: string | null }
) {
  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    include: { records: true },
  });
  if (!batch) throw new Error("Batch not found");
  if (!batch.profileId) throw new Error("Batch has no profile");

  await prisma.batch.update({
    where: { id: batchId },
    data: { status: "PROCESSING" },
  });

  const rows: FilterInputRow[] = batch.records.map((r) =>
    JSON.parse(r.originalRowJson)
  );

  const decisions = await filterRowsForProfile(batch.profileId, rows, {
    selectedSources: opts?.selectedSources,
  });

  // Persist decisions
  for (let i = 0; i < batch.records.length; i++) {
    const record = batch.records[i];
    const decision = decisions[i];
    if (!decision) continue;

    let jobId: string | null = null;
    let companyId = decision.matchedCompanyId;

    // Ensure company exists for clean / review rows
    if (!companyId && decision.originalRow.companyName) {
      try {
        const c = await findOrCreateCompany(decision.originalRow.companyName);
        companyId = c.id;
      } catch {
        // ignore
      }
    }

    if (decision.originalRow.jobLink) {
      const link = normalizeJobLink(decision.originalRow.jobLink);
      const job = await prisma.job.create({
        data: {
          companyId,
          source: decision.originalRow.source || link.source || "CSV",
          sourceJobId: decision.sourceJobId,
          originalTitle: decision.originalRow.jobTitle,
          normalizedTitle: decision.normalizedTitle || normalizeJobTitle(decision.originalRow.jobTitle),
          originalUrl: decision.originalRow.jobLink,
          normalizedUrl: decision.normalizedUrl || link.normalizedUrl,
          state: decision.originalRow.state || null,
          postedDate: decision.parsedDate,
          applicationMethod: decision.originalRow.applicationMethod || null,
          pageStatus: decision.originalRow.pageStatus || null,
          lastVerifiedAt: decision.originalRow.fromFetch ? new Date() : null,
        },
      });
      jobId = job.id;
    }

    await prisma.batchRecord.update({
      where: { id: record.id },
      data: {
        jobId,
        resultStatus: decision.resultStatus,
        primaryReason: decision.primaryReason,
        secondaryReasonsJson: JSON.stringify(decision.secondaryReasons),
        matchedCompanyId: companyId,
        matchedList: decision.matchedList,
        matchConfidence: decision.matchConfidence,
      },
    });
  }

  await prisma.batch.update({
    where: { id: batchId },
    data: { status: "COMPLETED", filteredAt: new Date() },
  });

  await writeAudit({
    userId: opts?.userId || null,
    action: "FILTER_RUN",
    entityType: "Batch",
    entityId: batchId,
    details: summarizeDecisions(decisions),
  });

  return { batchId, summary: summarizeDecisions(decisions) };
}

function summarizeDecisions(decisions: FilterDecision[]) {
  const counts: Record<string, number> = {};
  for (const d of decisions) {
    counts[d.resultStatus] = (counts[d.resultStatus] || 0) + 1;
  }
  return { total: decisions.length, counts };
}

export async function approveCleanRecords(opts: {
  batchId: string;
  recordIds?: string[] | null; // null = all clean non-rejected
  userId: string | null;
}) {
  const batch = await prisma.batch.findUnique({ where: { id: opts.batchId } });
  if (!batch?.profileId) throw new Error("Batch not found or missing profile");

  const where = {
    batchId: opts.batchId,
    resultStatus: "CLEAN",
    operatorRejected: false,
    approved: false,
    ...(opts.recordIds?.length ? { id: { in: opts.recordIds } } : {}),
  };

  const records = await prisma.batchRecord.findMany({
    where,
    include: { job: true, matchedCompany: true },
  });

  for (const record of records) {
    const row = JSON.parse(record.originalRowJson) as FilterInputRow;
    const company =
      record.matchedCompany ||
      (row.companyName ? await findOrCreateCompany(row.companyName) : null);

    if (!company) continue;

    // Company-level RUNNING lead
    await prisma.profileCompanyStatus.upsert({
      where: {
        profileId_companyId_status: {
          profileId: batch.profileId,
          companyId: company.id,
          status: "RUNNING",
        },
      },
      create: {
        profileId: batch.profileId,
        companyId: company.id,
        status: "RUNNING",
        active: true,
        sourceRecordId: record.jobId,
        recordDate: record.job?.postedDate || new Date(),
      },
      update: {
        active: true,
        sourceRecordId: record.jobId,
        recordDate: record.job?.postedDate || new Date(),
        archiveDate: null,
      },
    });

    await prisma.batchRecord.update({
      where: { id: record.id },
      data: { approved: true },
    });
  }

  await prisma.batch.update({
    where: { id: opts.batchId },
    data: {
      status: "APPROVED",
      approvedAt: new Date(),
      approvedById: opts.userId,
    },
  });

  await writeAudit({
    userId: opts.userId,
    action: "BATCH_APPROVE",
    entityType: "Batch",
    entityId: opts.batchId,
    details: { approvedCount: records.length },
  });

  return { approvedCount: records.length };
}

export async function rejectCleanRecord(opts: {
  recordId: string;
  reason: string;
  blockLater?: boolean;
  userId: string | null;
}) {
  const record = await prisma.batchRecord.update({
    where: { id: opts.recordId },
    data: {
      operatorRejected: true,
      operatorRejectReason: opts.reason,
    },
    include: { batch: true },
  });

  if (opts.blockLater && record.matchedCompanyId && record.profileId) {
    await prisma.profileCompanyStatus.upsert({
      where: {
        profileId_companyId_status: {
          profileId: record.profileId,
          companyId: record.matchedCompanyId,
          status: "RUNNING",
        },
      },
      create: {
        profileId: record.profileId,
        companyId: record.matchedCompanyId,
        status: "RUNNING",
        active: true,
        recordDate: new Date(),
      },
      update: { active: true },
    });
  }

  await writeAudit({
    userId: opts.userId,
    action: "RECORD_OPERATOR_REJECT",
    entityType: "BatchRecord",
    entityId: opts.recordId,
    details: { reason: opts.reason, blockLater: !!opts.blockLater },
  });

  return record;
}

export async function exportBatchCsv(
  batchId: string,
  exportType: "CLEAN" | "REJECTED" | "AUDIT"
) {
  const batch = await prisma.batch.findUnique({
    where: { id: batchId },
    include: {
      profile: true,
      records: { include: { matchedCompany: true, job: true } },
    },
  });
  if (!batch) throw new Error("Batch not found");

  const profileName = batch.profile?.name || "";
  const filteredAt = batch.filteredAt
    ? batch.filteredAt.toISOString()
    : "";

  if (exportType === "CLEAN") {
    const clean = batch.records.filter((r) => r.resultStatus === "CLEAN");
    const columns = [
      "Date",
      "Company Name",
      "Job Title",
      "Job Link",
      "Checkbox",
      "Extra Column",
      "Profile",
      "Source",
      "State",
      "Normalized Company",
      "Result Status",
      "Filtered At",
      "Batch ID",
    ];
    const data = clean.map((r) => {
      const row = JSON.parse(r.originalRowJson) as FilterInputRow;
      return {
        Date: row.date,
        "Company Name": row.companyName,
        "Job Title": row.jobTitle,
        "Job Link": row.jobLink,
        Checkbox: row.checkbox || "",
        "Extra Column": row.extraColumn || "",
        Profile: profileName,
        Source: row.source || "CSV",
        State: row.state || "",
        "Normalized Company":
          r.matchedCompany?.normalizedName || "",
        "Result Status": r.resultStatus || "",
        "Filtered At": filteredAt,
        "Batch ID": batchId,
      };
    });
    const content = rowsToCsv(data, columns);
    const exportRec = await prisma.exportRecord.create({
      data: {
        batchId,
        profileId: batch.profileId,
        exportType: "CLEAN",
        filename: `clean-${batchId}.csv`,
        rowCount: data.length,
        content,
      },
    });
    return exportRec;
  }

  if (exportType === "REJECTED") {
    const rejected = batch.records.filter(
      (r) => r.resultStatus && r.resultStatus !== "CLEAN"
    );
    const columns = [
      "Date",
      "Company Name",
      "Job Title",
      "Job Link",
      "Checkbox",
      "Extra Column",
      "Profile",
      "Source",
      "Result Status",
      "Primary Rejection Reason",
      "Secondary Reasons",
      "Matched Company",
      "Matched List",
      "Matching Confidence",
      "Batch ID",
    ];
    const data = rejected.map((r) => {
      const row = JSON.parse(r.originalRowJson) as FilterInputRow;
      return {
        Date: row.date,
        "Company Name": row.companyName,
        "Job Title": row.jobTitle,
        "Job Link": row.jobLink,
        Checkbox: row.checkbox || "",
        "Extra Column": row.extraColumn || "",
        Profile: profileName,
        Source: row.source || "CSV",
        "Result Status": r.resultStatus || "",
        "Primary Rejection Reason": r.primaryReason || "",
        "Secondary Reasons": r.secondaryReasonsJson || "[]",
        "Matched Company": r.matchedCompany?.canonicalName || "",
        "Matched List": r.matchedList || "",
        "Matching Confidence":
          r.matchConfidence != null ? String(r.matchConfidence) : "",
        "Batch ID": batchId,
      };
    });
    const content = rowsToCsv(data, columns);
    return prisma.exportRecord.create({
      data: {
        batchId,
        profileId: batch.profileId,
        exportType: "REJECTED",
        filename: `rejected-${batchId}.csv`,
        rowCount: data.length,
        content,
      },
    });
  }

  // AUDIT — all rows
  const columns = [
    "Date",
    "Company Name",
    "Job Title",
    "Job Link",
    "Checkbox",
    "Extra Column",
    "Profile",
    "Source",
    "State",
    "Result Status",
    "Primary Reason",
    "Secondary Reasons",
    "Matched Company",
    "Matched List",
    "Match Confidence",
    "Approved",
    "Operator Rejected",
    "Filtered At",
    "Batch ID",
  ];
  const data = batch.records.map((r) => {
    const row = JSON.parse(r.originalRowJson) as FilterInputRow;
    return {
      Date: row.date,
      "Company Name": row.companyName,
      "Job Title": row.jobTitle,
      "Job Link": row.jobLink,
      Checkbox: row.checkbox || "",
      "Extra Column": row.extraColumn || "",
      Profile: profileName,
      Source: row.source || "CSV",
      State: row.state || "",
      "Result Status": r.resultStatus || "",
      "Primary Reason": r.primaryReason || "",
      "Secondary Reasons": r.secondaryReasonsJson || "[]",
      "Matched Company": r.matchedCompany?.canonicalName || "",
      "Matched List": r.matchedList || "",
      "Match Confidence":
        r.matchConfidence != null ? String(r.matchConfidence) : "",
      Approved: r.approved ? "yes" : "no",
      "Operator Rejected": r.operatorRejected ? "yes" : "no",
      "Filtered At": filteredAt,
      "Batch ID": batchId,
    };
  });
  const content = rowsToCsv(data, columns);
  return prisma.exportRecord.create({
    data: {
      batchId,
      profileId: batch.profileId,
      exportType: "AUDIT",
      filename: `audit-${batchId}.csv`,
      rowCount: data.length,
      content,
    },
  });
}

void formatDisplayDate;
