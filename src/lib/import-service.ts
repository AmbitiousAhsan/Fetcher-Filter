import { prisma } from "./db";
import type { ImportMode, ListType } from "./constants";
import type { CsvRow } from "./constants";
import { findOrCreateCompany } from "./companies";
import { normalizeJobTitle, normalizeJobLink } from "./normalization";
import { parseFlexibleDate } from "./dates";
import { writeAudit } from "./audit";

export async function confirmReferenceImport(opts: {
  listType: ListType;
  profileId: string | null;
  mode: ImportMode;
  filename: string;
  rows: CsvRow[];
  errors: { rowNumber: number; reason: string }[];
  userId: string | null;
}) {
  const { listType, profileId, mode, filename, rows, errors, userId } = opts;

  if (
    listType !== "STAFFING_AGENCY" &&
    listType !== "JOB_TITLES" &&
    !profileId
  ) {
    throw new Error("profileId is required for this list type");
  }

  const batch = await prisma.batch.create({
    data: {
      type: "REFERENCE_IMPORT",
      profileId,
      status: "PROCESSING",
      listType,
      importMode: mode,
      sourceFilename: filename,
      createdById: userId,
      errorReportJson: JSON.stringify(errors),
    },
  });

  try {
    if (listType === "JOB_TITLES") {
      await importJobTitles(profileId!, mode, rows);
    } else if (listType === "STAFFING_AGENCY") {
      await importGlobalStatus(mode, rows, "STAFFING_AGENCY");
    } else if (
      listType === "CLOSED_CLIENT" ||
      listType === "HOT_LEAD" ||
      listType === "RUNNING"
    ) {
      await importProfileStatus(profileId!, mode, rows, listType);
    } else {
      throw new Error(`Unsupported reference list type: ${listType}`);
    }

    // Mark setup flags
    if (profileId) {
      const updates: Record<string, boolean> = {};
      if (listType === "CLOSED_CLIENT") updates.closedClientsInitialized = true;
      if (listType === "HOT_LEAD") updates.hotLeadsInitialized = true;
      if (listType === "RUNNING") updates.runningDbInitialized = true;
      if (Object.keys(updates).length) {
        await prisma.profile.update({
          where: { id: profileId },
          data: updates,
        });
      }
    }

    await prisma.batch.update({
      where: { id: batch.id },
      data: { status: "COMPLETED" },
    });

    await writeAudit({
      userId,
      action: "IMPORT_CONFIRM",
      entityType: "Batch",
      entityId: batch.id,
      details: {
        listType,
        profileId,
        mode,
        filename,
        accepted: rows.length,
        failed: errors.length,
      },
    });

    return { batchId: batch.id, accepted: rows.length, failed: errors.length };
  } catch (e) {
    await prisma.batch.update({
      where: { id: batch.id },
      data: { status: "FAILED" },
    });
    throw e;
  }
}

async function importJobTitles(
  profileId: string,
  mode: ImportMode,
  rows: CsvRow[]
) {
  if (mode === "REPLACE") {
    await prisma.jobTitle.deleteMany({ where: { profileId } });
  }

  for (const row of rows) {
    const title = row.jobTitle || row.companyName;
    const normalizedTitle = normalizeJobTitle(title);
    if (!normalizedTitle) continue;

    if (mode === "UPDATE") {
      await prisma.jobTitle.upsert({
        where: {
          profileId_normalizedTitle: { profileId, normalizedTitle },
        },
        create: {
          profileId,
          title,
          normalizedTitle,
          active: true,
        },
        update: { title, active: true },
      });
    } else {
      // ADD or after REPLACE
      await prisma.jobTitle.upsert({
        where: {
          profileId_normalizedTitle: { profileId, normalizedTitle },
        },
        create: {
          profileId,
          title,
          normalizedTitle,
          active: true,
        },
        update: { title, active: true },
      });
    }
  }
}

async function importGlobalStatus(
  mode: ImportMode,
  rows: CsvRow[],
  status: string
) {
  if (mode === "REPLACE") {
    await prisma.globalCompanyStatus.updateMany({
      where: { status },
      data: { active: false },
    });
  }

  for (const row of rows) {
    const company = await findOrCreateCompany(row.companyName);
    await prisma.globalCompanyStatus.upsert({
      where: {
        companyId_status: { companyId: company.id, status },
      },
      create: {
        companyId: company.id,
        status,
        active: true,
      },
      update: { active: true },
    });
  }
}

async function importProfileStatus(
  profileId: string,
  mode: ImportMode,
  rows: CsvRow[],
  status: "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING"
) {
  if (mode === "REPLACE") {
    await prisma.profileCompanyStatus.updateMany({
      where: { profileId, status },
      data: { active: false },
    });
  }

  for (const row of rows) {
    const company = await findOrCreateCompany(row.companyName);
    const recordDate = parseFlexibleDate(row.date) || new Date();

    // Also store job if link present (for RUNNING URL dedupe)
    let sourceRecordId: string | null = null;
    if (status === "RUNNING" && row.jobLink) {
      const link = normalizeJobLink(row.jobLink);
      const job = await prisma.job.create({
        data: {
          companyId: company.id,
          source: link.source || "CSV",
          sourceJobId: link.sourceJobId,
          originalTitle: row.jobTitle,
          normalizedTitle: normalizeJobTitle(row.jobTitle),
          originalUrl: row.jobLink,
          normalizedUrl: link.normalizedUrl,
          postedDate: recordDate,
          pageStatus: "VALID",
        },
      });
      sourceRecordId = job.id;
    }

    const existing = await prisma.profileCompanyStatus.findUnique({
      where: {
        profileId_companyId_status: { profileId, companyId: company.id, status },
      },
    });

    if (existing) {
      await prisma.profileCompanyStatus.update({
        where: { id: existing.id },
        data: {
          active: true,
          sourceRecordId: sourceRecordId || existing.sourceRecordId,
          recordDate,
          archiveDate: null,
        },
      });
    } else if (mode !== "UPDATE" || !existing) {
      await prisma.profileCompanyStatus.create({
        data: {
          profileId,
          companyId: company.id,
          status,
          active: true,
          sourceRecordId,
          recordDate,
        },
      });
    }
  }
}

export async function markListIntentionallyEmpty(
  profileId: string,
  listType: "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING"
) {
  const data: Record<string, boolean> = {};
  if (listType === "CLOSED_CLIENT") data.closedClientsInitialized = true;
  if (listType === "HOT_LEAD") data.hotLeadsInitialized = true;
  if (listType === "RUNNING") data.runningDbInitialized = true;
  return prisma.profile.update({ where: { id: profileId }, data });
}

export function isProfileReadyForFilter(
  profile: {
    closedClientsInitialized: boolean;
    hotLeadsInitialized: boolean;
    runningDbInitialized: boolean;
    jobTitleCount?: number;
  },
  staffingAgencyExists: boolean
): { ready: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!profile.runningDbInitialized) missing.push("Running database not initialized");
  if (!staffingAgencyExists) missing.push("Global staffing-agency list missing");
  const titleCount = profile.jobTitleCount ?? 0;
  if (titleCount < 1) missing.push("At least one job title required");
  // Closed/hot may be empty but must be acknowledged
  if (!profile.closedClientsInitialized) {
    missing.push("Closed clients not set (upload or mark empty)");
  }
  if (!profile.hotLeadsInitialized) {
    missing.push("Hot leads not set (upload or mark empty)");
  }
  return { ready: missing.length === 0, missing };
}
