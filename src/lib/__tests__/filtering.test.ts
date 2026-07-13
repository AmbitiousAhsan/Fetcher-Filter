import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "../db";
import { normalizeCompanyName, normalizeJobTitle } from "../normalization";
import { filterRowsForProfile } from "../filtering";
import type { FilterInputRow } from "../filtering";

describe("filtering engine", () => {
  let profileA: string;
  let profileB: string;

  beforeAll(async () => {
    await prisma.batchRecord.deleteMany();
    await prisma.batch.deleteMany();
    await prisma.fetchTask.deleteMany();
    await prisma.fetchPlan.deleteMany();
    await prisma.exportRecord.deleteMany();
    await prisma.profileCompanyStatus.deleteMany();
    await prisma.globalCompanyStatus.deleteMany();
    await prisma.companyAlias.deleteMany();
    await prisma.job.deleteMany();
    await prisma.jobTitle.deleteMany();
    await prisma.auditLog.deleteMany();
    await prisma.company.deleteMany();
    await prisma.profile.deleteMany();

    const a = await prisma.profile.create({
      data: {
        name: "Filter Test A",
        closedClientsInitialized: true,
        hotLeadsInitialized: true,
        runningDbInitialized: true,
      },
    });
    const b = await prisma.profile.create({
      data: {
        name: "Filter Test B",
        closedClientsInitialized: true,
        hotLeadsInitialized: true,
        runningDbInitialized: true,
      },
    });
    profileA = a.id;
    profileB = b.id;

    await prisma.jobTitle.create({
      data: {
        profileId: a.id,
        title: "Medical Biller",
        normalizedTitle: normalizeJobTitle("Medical Biller"),
      },
    });

    const agency = await prisma.company.create({
      data: {
        canonicalName: "MedStaff Solutions",
        normalizedName: normalizeCompanyName("MedStaff Solutions"),
      },
    });
    await prisma.globalCompanyStatus.create({
      data: { companyId: agency.id, status: "STAFFING_AGENCY", active: true },
    });
    // Confirmed alias so LLC form auto-blocks
    await prisma.companyAlias.create({
      data: {
        companyId: agency.id,
        alias: "MedStaff Solutions LLC",
        normalizedAlias: normalizeCompanyName("MedStaff Solutions LLC"),
        source: "MANUAL",
      },
    });

    const closed = await prisma.company.create({
      data: {
        canonicalName: "Summit Medical Group",
        normalizedName: normalizeCompanyName("Summit Medical Group"),
      },
    });
    await prisma.profileCompanyStatus.create({
      data: {
        profileId: a.id,
        companyId: closed.id,
        status: "CLOSED_CLIENT",
        active: true,
      },
    });

    const hot = await prisma.company.create({
      data: {
        canonicalName: "CareFirst Health",
        normalizedName: normalizeCompanyName("CareFirst Health"),
      },
    });
    await prisma.profileCompanyStatus.create({
      data: {
        profileId: a.id,
        companyId: hot.id,
        status: "HOT_LEAD",
        active: true,
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("blocks staffing agencies for every profile", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "MedStaff Solutions LLC",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=staffing001aaa",
      },
    ];
    const a = await filterRowsForProfile(profileA, rows);
    const b = await filterRowsForProfile(profileB, rows);
    expect(a[0].resultStatus).toBe("BLOCKED_STAFFING_AGENCY");
    expect(b[0].resultStatus).toBe("BLOCKED_STAFFING_AGENCY");
  });

  it("blocks closed clients only for the owning profile", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "Summit Medical Group",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=closed001bbbb",
      },
    ];
    const a = await filterRowsForProfile(profileA, rows);
    const b = await filterRowsForProfile(profileB, rows);
    expect(a[0].resultStatus).toBe("BLOCKED_CLOSED_CLIENT");
    expect(b[0].resultStatus).toBe("CLEAN");
  });

  it("blocks hot leads only for the owning profile", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "CareFirst Health LLC",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=hotlead001ccc",
      },
    ];
    const a = await filterRowsForProfile(profileA, rows);
    const b = await filterRowsForProfile(profileB, rows);
    expect(a[0].resultStatus).toBe("BLOCKED_HOT_LEAD");
    expect(b[0].resultStatus).toBe("CLEAN");
  });

  it("detects batch duplicates by company-level lead", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "Lakeside Medical Center",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=dup001dddddd",
      },
      {
        date: "2026-07-13",
        companyName: "Lakeside Medical Center",
        jobTitle: "Billing Coordinator",
        jobLink: "https://www.indeed.com/viewjob?jk=dup002eeeeee",
      },
    ];
    const decisions = await filterRowsForProfile(profileA, rows);
    expect(decisions[0].resultStatus).toBe("CLEAN");
    expect(decisions[1].resultStatus).toBe("DUPLICATE_BATCH");
  });

  it("rejects external apply fetched jobs", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "Pacific Coast Clinics",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=ext001fffffff",
        fromFetch: true,
        source: "INDEED",
        pageStatus: "VALID",
        applicationMethod: "EXTERNAL",
      },
    ];
    const decisions = await filterRowsForProfile(profileA, rows, {
      selectedSources: ["INDEED"],
    });
    expect(decisions[0].resultStatus).toBe("EXTERNAL_APPLY");
  });

  it("marks clean eligible jobs", async () => {
    const rows: FilterInputRow[] = [
      {
        date: "2026-07-13",
        companyName: "Horizon RCM Services",
        jobTitle: "Medical Biller",
        jobLink: "https://www.indeed.com/viewjob?jk=clean001ggggg",
      },
    ];
    const decisions = await filterRowsForProfile(profileA, rows);
    expect(decisions[0].resultStatus).toBe("CLEAN");
    expect(decisions[0].primaryReason).toContain("Eligible");
  });
});
