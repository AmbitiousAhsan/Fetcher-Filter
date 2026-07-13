import { prisma } from "@/lib/db";
import { json, error, readJson } from "@/lib/api";
import { writeAudit, getOrCreateDefaultAdmin } from "@/lib/audit";
import { isProfileReadyForFilter } from "@/lib/import-service";
import { normalizeJobTitle } from "@/lib/normalization";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const profile = await prisma.profile.findUnique({
    where: { id },
    include: {
      jobTitles: { orderBy: [{ priority: "desc" }, { title: "asc" }] },
      profileCompanyStatuses: {
        where: { active: true },
        include: { company: true },
      },
      _count: { select: { batches: true } },
    },
  });
  if (!profile) return error("Profile not found", 404);

  const staffingExists =
    (await prisma.globalCompanyStatus.count({
      where: { status: "STAFFING_AGENCY", active: true },
    })) > 0;

  const counts = {
    closedClients: profile.profileCompanyStatuses.filter(
      (s) => s.status === "CLOSED_CLIENT"
    ).length,
    hotLeads: profile.profileCompanyStatuses.filter(
      (s) => s.status === "HOT_LEAD"
    ).length,
    running: profile.profileCompanyStatuses.filter(
      (s) => s.status === "RUNNING"
    ).length,
    jobTitles: profile.jobTitles.filter((t) => t.active).length,
  };

  const readiness = isProfileReadyForFilter(
    {
      closedClientsInitialized: profile.closedClientsInitialized,
      hotLeadsInitialized: profile.hotLeadsInitialized,
      runningDbInitialized: profile.runningDbInitialized,
      jobTitleCount: counts.jobTitles,
    },
    staffingExists
  );

  return json({ ...profile, counts, readiness });
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = await readJson<{
    name?: string;
    status?: string;
    markEmpty?: "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING";
    jobTitles?: {
      id?: string;
      title: string;
      priority?: number;
      active?: boolean;
    }[];
  }>(req);

  const existing = await prisma.profile.findUnique({ where: { id } });
  if (!existing) return error("Profile not found", 404);

  const admin = await getOrCreateDefaultAdmin();
  const data: Record<string, unknown> = {};
  if (body.name) data.name = body.name.trim();
  if (body.status) data.status = body.status;
  if (body.markEmpty === "CLOSED_CLIENT") data.closedClientsInitialized = true;
  if (body.markEmpty === "HOT_LEAD") data.hotLeadsInitialized = true;
  if (body.markEmpty === "RUNNING") data.runningDbInitialized = true;

  const profile = await prisma.profile.update({ where: { id }, data });

  if (body.jobTitles) {
    for (const t of body.jobTitles) {
      const normalizedTitle = normalizeJobTitle(t.title);
      if (t.id) {
        await prisma.jobTitle.update({
          where: { id: t.id },
          data: {
            title: t.title,
            normalizedTitle,
            priority: t.priority ?? 0,
            active: t.active ?? true,
          },
        });
      } else {
        await prisma.jobTitle.upsert({
          where: {
            profileId_normalizedTitle: { profileId: id, normalizedTitle },
          },
          create: {
            profileId: id,
            title: t.title,
            normalizedTitle,
            priority: t.priority ?? 0,
            active: t.active ?? true,
          },
          update: {
            title: t.title,
            priority: t.priority ?? 0,
            active: t.active ?? true,
          },
        });
      }
    }
  }

  await writeAudit({
    userId: admin.id,
    action: "PROFILE_UPDATE",
    entityType: "Profile",
    entityId: id,
    details: body,
  });

  return json(profile);
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const admin = await getOrCreateDefaultAdmin();
  const profile = await prisma.profile.update({
    where: { id },
    data: { status: "ARCHIVED" },
  });
  await writeAudit({
    userId: admin.id,
    action: "PROFILE_ARCHIVE",
    entityType: "Profile",
    entityId: id,
  });
  return json(profile);
}
