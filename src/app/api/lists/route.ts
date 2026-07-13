import { prisma } from "@/lib/db";
import { json, error, readJson } from "@/lib/api";
import { findOrCreateCompany, addCompanyAlias } from "@/lib/companies";
import { getOrCreateDefaultAdmin, writeAudit } from "@/lib/audit";
import { subDays } from "date-fns";
import { RUNNING_DB_ACTIVE_DAYS } from "@/lib/constants";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type"); // CLOSED_CLIENT | HOT_LEAD | STAFFING_AGENCY | RUNNING
  const profileId = searchParams.get("profileId");
  const q = searchParams.get("q")?.toLowerCase() || "";

  if (type === "STAFFING_AGENCY") {
    const rows = await prisma.globalCompanyStatus.findMany({
      where: { status: "STAFFING_AGENCY", active: true },
      include: { company: { include: { aliases: true } } },
      orderBy: { updatedAt: "desc" },
    });
    const filtered = q
      ? rows.filter(
          (r) =>
            r.company.canonicalName.toLowerCase().includes(q) ||
            r.company.normalizedName.includes(q) ||
            r.company.aliases.some((a) =>
              a.alias.toLowerCase().includes(q)
            )
        )
      : rows;
    return json(filtered);
  }

  if (!profileId) return error("profileId required");
  if (!type || !["CLOSED_CLIENT", "HOT_LEAD", "RUNNING"].includes(type)) {
    return error("Invalid type");
  }

  const cutoff = subDays(new Date(), RUNNING_DB_ACTIVE_DAYS);
  const rows = await prisma.profileCompanyStatus.findMany({
    where: {
      profileId,
      status: type,
      active: true,
      ...(type === "RUNNING"
        ? {
            OR: [
              { recordDate: { gte: cutoff } },
              { recordDate: null, createdAt: { gte: cutoff } },
            ],
          }
        : {}),
    },
    include: { company: { include: { aliases: true } } },
    orderBy: { updatedAt: "desc" },
  });

  const filtered = q
    ? rows.filter(
        (r) =>
          r.company.canonicalName.toLowerCase().includes(q) ||
          r.company.normalizedName.includes(q)
      )
    : rows;

  return json(filtered);
}

export async function POST(req: Request) {
  const body = await readJson<{
    action: "add_company" | "add_alias" | "change_status" | "false_positive";
    type?: string;
    profileId?: string | null;
    companyName?: string;
    companyId?: string;
    alias?: string;
    status?: string;
    active?: boolean;
  }>(req);

  const admin = await getOrCreateDefaultAdmin();

  if (body.action === "add_company") {
    if (!body.companyName || !body.type) return error("companyName and type required");
    const company = await findOrCreateCompany(body.companyName);

    if (body.type === "STAFFING_AGENCY") {
      const row = await prisma.globalCompanyStatus.upsert({
        where: {
          companyId_status: { companyId: company.id, status: "STAFFING_AGENCY" },
        },
        create: { companyId: company.id, status: "STAFFING_AGENCY", active: true },
        update: { active: true },
      });
      await writeAudit({
        userId: admin.id,
        action: "AGENCY_ADD",
        entityType: "Company",
        entityId: company.id,
      });
      return json({ company, status: row });
    }

    if (!body.profileId) return error("profileId required");
    const row = await prisma.profileCompanyStatus.upsert({
      where: {
        profileId_companyId_status: {
          profileId: body.profileId,
          companyId: company.id,
          status: body.type,
        },
      },
      create: {
        profileId: body.profileId,
        companyId: company.id,
        status: body.type,
        active: true,
        recordDate: new Date(),
      },
      update: { active: true },
    });
    return json({ company, status: row });
  }

  if (body.action === "add_alias") {
    if (!body.companyId || !body.alias) return error("companyId and alias required");
    const alias = await addCompanyAlias({
      companyId: body.companyId,
      alias: body.alias,
      source: "MANUAL",
      confirmedById: admin.id,
    });
    await writeAudit({
      userId: admin.id,
      action: "ALIAS_CONFIRM",
      entityType: "CompanyAlias",
      entityId: alias.id,
      details: body,
    });
    return json(alias);
  }

  if (body.action === "change_status" || body.action === "false_positive") {
    if (!body.companyId || !body.type) return error("companyId and type required");
    const active = body.action === "false_positive" ? false : body.active !== false;

    if (body.type === "STAFFING_AGENCY") {
      const row = await prisma.globalCompanyStatus.update({
        where: {
          companyId_status: {
            companyId: body.companyId,
            status: "STAFFING_AGENCY",
          },
        },
        data: { active },
      });
      return json(row);
    }

    if (!body.profileId) return error("profileId required");
    const row = await prisma.profileCompanyStatus.update({
      where: {
        profileId_companyId_status: {
          profileId: body.profileId,
          companyId: body.companyId,
          status: body.type,
        },
      },
      data: { active },
    });
    return json(row);
  }

  return error("Unknown action");
}
