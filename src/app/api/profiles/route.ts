import { prisma } from "@/lib/db";
import { json, error, readJson } from "@/lib/api";
import { getOrCreateDefaultAdmin, writeAudit } from "@/lib/audit";
import { DEFAULT_JOB_TITLES } from "@/lib/constants";
import { normalizeJobTitle } from "@/lib/normalization";
import { isProfileReadyForFilter } from "@/lib/import-service";

export async function GET() {
  const profiles = await prisma.profile.findMany({
    where: { status: "ACTIVE" },
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          jobTitles: true,
          batches: true,
          profileCompanyStatuses: true,
        },
      },
      jobTitles: { where: { active: true }, select: { id: true } },
    },
  });

  const staffingExists =
    (await prisma.globalCompanyStatus.count({
      where: { status: "STAFFING_AGENCY", active: true },
    })) > 0;

  const enriched = profiles.map((p) => {
    const readiness = isProfileReadyForFilter(
      {
        closedClientsInitialized: p.closedClientsInitialized,
        hotLeadsInitialized: p.hotLeadsInitialized,
        runningDbInitialized: p.runningDbInitialized,
        jobTitleCount: p.jobTitles.length,
      },
      staffingExists
    );
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      closedClientsInitialized: p.closedClientsInitialized,
      hotLeadsInitialized: p.hotLeadsInitialized,
      runningDbInitialized: p.runningDbInitialized,
      titleCount: p._count.jobTitles,
      ready: readiness.ready,
      missing: readiness.missing,
    };
  });

  return json(enriched);
}

export async function POST(req: Request) {
  const body = await readJson<{
    name: string;
    copyDefaultTitles?: boolean;
  }>(req);

  if (!body.name?.trim()) return error("Name is required");

  const admin = await getOrCreateDefaultAdmin();

  const profile = await prisma.profile.create({
    data: {
      name: body.name.trim(),
      status: "ACTIVE",
    },
  });

  if (body.copyDefaultTitles !== false) {
    for (const [i, title] of DEFAULT_JOB_TITLES.entries()) {
      await prisma.jobTitle.create({
        data: {
          profileId: profile.id,
          title,
          normalizedTitle: normalizeJobTitle(title),
          priority: DEFAULT_JOB_TITLES.length - i,
          active: true,
        },
      });
    }
  }

  await writeAudit({
    userId: admin.id,
    action: "PROFILE_CREATE",
    entityType: "Profile",
    entityId: profile.id,
    details: { name: profile.name },
  });

  return json(profile, 201);
}
