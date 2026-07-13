import { prisma } from "@/lib/db";
import { json } from "@/lib/api";

export async function GET() {
  const profiles = await prisma.profile.findMany({
    where: { status: "ACTIVE" },
    select: { id: true, name: true },
  });

  const latestBatches = await prisma.batch.findMany({
    where: { type: { in: ["FRESH_UPLOAD", "FETCH"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: {
      profile: { select: { name: true } },
      _count: { select: { records: true } },
    },
  });

  const batchSummaries = await Promise.all(
    latestBatches.map(async (b) => {
      const groups = await prisma.batchRecord.groupBy({
        by: ["resultStatus"],
        where: { batchId: b.id },
        _count: true,
      });
      const counts: Record<string, number> = {};
      for (const g of groups) {
        counts[g.resultStatus || "UNFILTERED"] = g._count;
      }
      return {
        id: b.id,
        type: b.type,
        status: b.status,
        profile: b.profile?.name,
        createdAt: b.createdAt,
        filteredAt: b.filteredAt,
        approvedAt: b.approvedAt,
        total: b._count.records,
        clean: counts.CLEAN || 0,
        blocked:
          (counts.BLOCKED_STAFFING_AGENCY || 0) +
          (counts.BLOCKED_CLOSED_CLIENT || 0) +
          (counts.BLOCKED_HOT_LEAD || 0) +
          (counts.EXTERNAL_APPLY || 0),
        review: counts.NEEDS_REVIEW || 0,
        duplicates:
          (counts.DUPLICATE_RUNNING || 0) + (counts.DUPLICATE_BATCH || 0),
      };
    })
  );

  const fetchPlans = await prisma.fetchPlan.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  const exports = await prisma.exportRecord.findMany({
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      id: true,
      filename: true,
      exportType: true,
      rowCount: true,
      createdAt: true,
      batchId: true,
    },
  });

  const staffingCount = await prisma.globalCompanyStatus.count({
    where: { status: "STAFFING_AGENCY", active: true },
  });

  return json({
    profiles,
    latestBatches: batchSummaries,
    fetchPlans,
    exports,
    staffingCount,
  });
}
