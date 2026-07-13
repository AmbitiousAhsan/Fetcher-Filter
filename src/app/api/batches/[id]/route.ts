import { prisma } from "@/lib/db";
import { json, error, readJson } from "@/lib/api";
import {
  runFilterOnBatch,
  approveCleanRecords,
  rejectCleanRecord,
} from "@/lib/batch-service";
import { getOrCreateDefaultAdmin } from "@/lib/audit";
import { addCompanyAlias } from "@/lib/companies";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const tab = searchParams.get("tab"); // clean | review | blocked | duplicates | invalid | fetch_errors

  const batch = await prisma.batch.findUnique({
    where: { id },
    include: { profile: true },
  });
  if (!batch) return error("Batch not found", 404);

  const statusFilter = status
    ? { resultStatus: status }
    : tab
      ? tabToFilter(tab)
      : {};

  const records = await prisma.batchRecord.findMany({
    where: { batchId: id, ...statusFilter },
    include: { matchedCompany: true, job: true },
    orderBy: { createdAt: "asc" },
  });

  const all = await prisma.batchRecord.groupBy({
    by: ["resultStatus"],
    where: { batchId: id },
    _count: true,
  });

  const counts: Record<string, number> = {};
  for (const g of all) {
    counts[g.resultStatus || "UNFILTERED"] = g._count;
  }

  return json({ batch, records, counts });
}

function tabToFilter(tab: string) {
  switch (tab) {
    case "clean":
      return { resultStatus: "CLEAN" };
    case "review":
      return { resultStatus: "NEEDS_REVIEW" };
    case "blocked":
      return {
        resultStatus: {
          in: [
            "BLOCKED_STAFFING_AGENCY",
            "BLOCKED_CLOSED_CLIENT",
            "BLOCKED_HOT_LEAD",
            "EXTERNAL_APPLY",
            "EXPIRED_OR_UNAVAILABLE",
            "SOURCE_NOT_SELECTED",
          ],
        },
      };
    case "duplicates":
      return {
        resultStatus: { in: ["DUPLICATE_RUNNING", "DUPLICATE_BATCH"] },
      };
    case "invalid":
      return {
        resultStatus: { in: ["INVALID_ROW", "INVALID_JOB_PAGE"] },
      };
    case "fetch_errors":
      return { resultStatus: "FETCH_ERROR" };
    default:
      return {};
  }
}

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await readJson<{
    action:
      | "filter"
      | "approve"
      | "reject_record"
      | "confirm_alias"
      | "resolve_review";
    recordIds?: string[];
    recordId?: string;
    reason?: string;
    blockLater?: boolean;
    companyId?: string;
    alias?: string;
    resolution?: "confirm_match" | "dismiss";
  }>(req);

  const admin = await getOrCreateDefaultAdmin();

  if (body.action === "filter") {
    const result = await runFilterOnBatch(id, { userId: admin.id });
    return json(result);
  }

  if (body.action === "approve") {
    const result = await approveCleanRecords({
      batchId: id,
      recordIds: body.recordIds,
      userId: admin.id,
    });
    return json(result);
  }

  if (body.action === "reject_record") {
    if (!body.recordId || !body.reason) return error("recordId and reason required");
    const result = await rejectCleanRecord({
      recordId: body.recordId,
      reason: body.reason,
      blockLater: body.blockLater,
      userId: admin.id,
    });
    return json(result);
  }

  if (body.action === "confirm_alias" || body.action === "resolve_review") {
    if (!body.recordId) return error("recordId required");
    const record = await prisma.batchRecord.findUnique({
      where: { id: body.recordId },
    });
    if (!record) return error("Record not found", 404);

    if (body.resolution === "confirm_match" || body.action === "confirm_alias") {
      if (!body.companyId || !body.alias) {
        // Use matched company + original company name
        const row = JSON.parse(record.originalRowJson);
        const companyId = body.companyId || record.matchedCompanyId;
        const alias = body.alias || row.companyName;
        if (!companyId || !alias) return error("companyId and alias required");
        await addCompanyAlias({
          companyId,
          alias,
          source: "REVIEW",
          confirmedById: admin.id,
        });
        // Re-mark as needing re-filter — set to blocked based on matched list if present
        if (record.matchedList === "STAFFING_AGENCY") {
          await prisma.batchRecord.update({
            where: { id: record.id },
            data: {
              resultStatus: "BLOCKED_STAFFING_AGENCY",
              primaryReason: "Confirmed alias match to staffing agency",
              matchConfidence: 1,
            },
          });
        } else if (record.matchedList === "CLOSED_CLIENT") {
          await prisma.batchRecord.update({
            where: { id: record.id },
            data: {
              resultStatus: "BLOCKED_CLOSED_CLIENT",
              primaryReason: "Confirmed alias match to closed client",
              matchConfidence: 1,
            },
          });
        } else if (record.matchedList === "HOT_LEAD") {
          await prisma.batchRecord.update({
            where: { id: record.id },
            data: {
              resultStatus: "BLOCKED_HOT_LEAD",
              primaryReason: "Confirmed alias match to hot lead",
              matchConfidence: 1,
            },
          });
        } else {
          await prisma.batchRecord.update({
            where: { id: record.id },
            data: {
              resultStatus: "CLEAN",
              primaryReason: "Review resolved — alias confirmed, eligible",
              matchConfidence: 1,
            },
          });
        }
      }
    } else if (body.resolution === "dismiss") {
      await prisma.batchRecord.update({
        where: { id: record.id },
        data: {
          resultStatus: "CLEAN",
          primaryReason: "Review dismissed — treated as new company",
          matchedCompanyId: null,
          matchedList: null,
          matchConfidence: null,
        },
      });
    }

    return json({ ok: true });
  }

  return error("Unknown action");
}
