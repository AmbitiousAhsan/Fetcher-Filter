import { PrismaClient } from "@prisma/client";
import { normalizeCompanyName, normalizeJobTitle } from "../src/lib/normalization";
import { DEFAULT_JOB_TITLES } from "../src/lib/constants";

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL || 'file:/workspace/prisma/dev.db' } } });

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: "admin@jobfetch.local" },
    create: {
      name: "System Admin",
      email: "admin@jobfetch.local",
      role: "ADMINISTRATOR",
    },
    update: {},
  });

  // Global staffing agencies
  const agencies = [
    "MedStaff Solutions",
    "Premier Staffing Group",
    "Adecco Healthcare",
    "Robert Half",
    "Kelly Services",
    "Maxim Healthcare Staffing",
  ];

  for (const name of agencies) {
    const company = await prisma.company.upsert({
      where: { normalizedName: normalizeCompanyName(name) },
      create: {
        canonicalName: name,
        normalizedName: normalizeCompanyName(name),
      },
      update: {},
    });
    await prisma.globalCompanyStatus.upsert({
      where: {
        companyId_status: { companyId: company.id, status: "STAFFING_AGENCY" },
      },
      create: { companyId: company.id, status: "STAFFING_AGENCY", active: true },
      update: { active: true },
    });
  }

  // Alias example
  const medstaff = await prisma.company.findUnique({
    where: { normalizedName: normalizeCompanyName("MedStaff Solutions") },
  });
  if (medstaff) {
    await prisma.companyAlias.upsert({
      where: { normalizedAlias: normalizeCompanyName("MedStaff Solutions LLC") },
      create: {
        companyId: medstaff.id,
        alias: "MedStaff Solutions LLC",
        normalizedAlias: normalizeCompanyName("MedStaff Solutions LLC"),
        source: "MANUAL",
        confirmedById: admin.id,
      },
      update: {},
    });
  }

  const profileNames = ["Malik Waqas", "Syed Akhtar", "Ahsan Khan"];
  for (const name of profileNames) {
    let profile = await prisma.profile.findFirst({ where: { name } });
    if (!profile) {
      profile = await prisma.profile.create({
        data: {
          name,
          status: "ACTIVE",
          closedClientsInitialized: true,
          hotLeadsInitialized: true,
          runningDbInitialized: true,
        },
      });
    } else {
      profile = await prisma.profile.update({
        where: { id: profile.id },
        data: {
          closedClientsInitialized: true,
          hotLeadsInitialized: true,
          runningDbInitialized: true,
        },
      });
    }

    for (const [i, title] of DEFAULT_JOB_TITLES.entries()) {
      await prisma.jobTitle.upsert({
        where: {
          profileId_normalizedTitle: {
            profileId: profile.id,
            normalizedTitle: normalizeJobTitle(title),
          },
        },
        create: {
          profileId: profile.id,
          title,
          normalizedTitle: normalizeJobTitle(title),
          priority: DEFAULT_JOB_TITLES.length - i,
          active: true,
        },
        update: { active: true },
      });
    }

    // Profile-specific closed / hot
    if (name === "Malik Waqas") {
      const closed = await upsertCompany("Summit Medical Group");
      await prisma.profileCompanyStatus.upsert({
        where: {
          profileId_companyId_status: {
            profileId: profile.id,
            companyId: closed.id,
            status: "CLOSED_CLIENT",
          },
        },
        create: {
          profileId: profile.id,
          companyId: closed.id,
          status: "CLOSED_CLIENT",
          active: true,
        },
        update: { active: true },
      });

      const hot = await upsertCompany("CareFirst Health");
      await prisma.profileCompanyStatus.upsert({
        where: {
          profileId_companyId_status: {
            profileId: profile.id,
            companyId: hot.id,
            status: "HOT_LEAD",
          },
        },
        create: {
          profileId: profile.id,
          companyId: hot.id,
          status: "HOT_LEAD",
          active: true,
        },
        update: { active: true },
      });
    }
  }

  console.log("Seed complete:", {
    admin: admin.email,
    agencies: agencies.length,
    profiles: profileNames,
  });
}

async function upsertCompany(name: string) {
  return prisma.company.upsert({
    where: { normalizedName: normalizeCompanyName(name) },
    create: {
      canonicalName: name,
      normalizedName: normalizeCompanyName(name),
    },
    update: {},
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
