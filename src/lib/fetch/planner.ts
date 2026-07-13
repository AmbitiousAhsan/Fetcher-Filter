import { prisma } from "../db";
import { getAdapter } from "./adapters";
import type { ValidatedJob } from "./adapters";
import type { JobSource } from "../constants";
import { writeAudit } from "../audit";
import { formatDisplayDate } from "../dates";
import type { FilterInputRow } from "../filtering";

export type FetchPlanInput = {
  profileIds: string[];
  states: string[];
  titles: string[];
  sources: JobSource[];
  postingAgeDays?: number;
  maxResults?: number;
  createdById?: string | null;
};

export async function createFetchPlan(input: FetchPlanInput) {
  const postingAgeDays = input.postingAgeDays ?? 3;
  const maxResults = input.maxResults ?? 200;

  const combinations =
    input.sources.length * input.states.length * input.titles.length;

  const plan = await prisma.fetchPlan.create({
    data: {
      profilesJson: JSON.stringify(input.profileIds),
      statesJson: JSON.stringify(input.states),
      titlesJson: JSON.stringify(input.titles),
      sourcesJson: JSON.stringify(input.sources),
      postingAgeDays,
      maxResults,
      status: "PLANNED",
      createdById: input.createdById || null,
      tasks: {
        create: input.sources.flatMap((source) =>
          input.states.flatMap((state) =>
            input.titles.map((jobTitle) => ({
              source,
              state,
              jobTitle,
              status: "PENDING",
            }))
          )
        ),
      },
    },
    include: { tasks: true },
  });

  await writeAudit({
    userId: input.createdById,
    action: "FETCH_PLAN_CREATE",
    entityType: "FetchPlan",
    entityId: plan.id,
    details: {
      combinations,
      estimatedRequests: combinations,
      profiles: input.profileIds.length,
      states: input.states.length,
      titles: input.titles.length,
      sources: input.sources,
      postingAgeDays,
      maxResults,
    },
  });

  return {
    plan,
    summary: {
      profiles: input.profileIds,
      states: input.states,
      titles: input.titles,
      sources: input.sources,
      totalSearchCombinations: combinations,
      estimatedRequestCount: combinations,
      maxResults,
      postingAgeDays,
    },
  };
}

/** In-memory store of validated jobs keyed by plan id (also persisted lightly via tasks). */
const planResults = new Map<string, ValidatedJob[]>();

export function getPlanValidatedJobs(planId: string): ValidatedJob[] {
  return planResults.get(planId) || [];
}

export async function startFetchPlan(planId: string) {
  const plan = await prisma.fetchPlan.findUnique({
    where: { id: planId },
    include: { tasks: true },
  });
  if (!plan) throw new Error("Fetch plan not found");

  await prisma.fetchPlan.update({
    where: { id: planId },
    data: { status: "RUNNING", startedAt: new Date() },
  });

  // Run tasks sequentially for predictability in Phase 1 (restartable per task)
  const collected: ValidatedJob[] = [...(planResults.get(planId) || [])];

  const pending = plan.tasks.filter(
    (t) => t.status === "PENDING" || t.status === "FAILED"
  );

  for (const task of pending) {
    await runFetchTask(task.id, collected);
  }

  planResults.set(planId, collected);

  const remaining = await prisma.fetchTask.count({
    where: {
      fetchPlanId: planId,
      status: { in: ["PENDING", "RUNNING", "RETRYING"] },
    },
  });

  const failed = await prisma.fetchTask.count({
    where: { fetchPlanId: planId, status: "FAILED" },
  });

  await prisma.fetchPlan.update({
    where: { id: planId },
    data: {
      status: remaining > 0 ? "RUNNING" : failed > 0 ? "COMPLETED" : "COMPLETED",
      completedAt: remaining > 0 ? null : new Date(),
    },
  });

  return getFetchProgress(planId);
}

async function runFetchTask(taskId: string, collected: ValidatedJob[]) {
  const task = await prisma.fetchTask.findUnique({ where: { id: taskId } });
  if (!task) return;

  await prisma.fetchTask.update({
    where: { id: taskId },
    data: { status: "RUNNING", startedAt: new Date(), errorMessage: null },
  });

  try {
    const plan = await prisma.fetchPlan.findUnique({
      where: { id: task.fetchPlanId },
    });
    if (!plan) throw new Error("Plan missing");

    const adapter = getAdapter(task.source);
    const raw = await adapter.search({
      state: task.state,
      jobTitle: task.jobTitle,
      postingAgeDays: plan.postingAgeDays,
      maxResults: plan.maxResults,
    });

    let validatedCount = 0;
    for (const r of raw) {
      const v = await adapter.validateJobPage(r);
      collected.push(v);
      if (v.pageStatus === "VALID") validatedCount++;
    }

    await prisma.fetchTask.update({
      where: { id: taskId },
      data: {
        status: "COMPLETED",
        rawCount: raw.length,
        validatedCount,
        completedAt: new Date(),
      },
    });
  } catch (e) {
    await prisma.fetchTask.update({
      where: { id: taskId },
      data: {
        status: "FAILED",
        errorMessage: e instanceof Error ? e.message : String(e),
        completedAt: new Date(),
      },
    });
  }
}

export async function retryFailedTasks(planId: string) {
  await prisma.fetchTask.updateMany({
    where: { fetchPlanId: planId, status: "FAILED" },
    data: { status: "PENDING", errorMessage: null },
  });
  return startFetchPlan(planId);
}

export async function pauseFetchPlan(planId: string) {
  return prisma.fetchPlan.update({
    where: { id: planId },
    data: { status: "PAUSED" },
  });
}

export async function getFetchProgress(planId: string) {
  const plan = await prisma.fetchPlan.findUnique({
    where: { id: planId },
    include: { tasks: true },
  });
  if (!plan) throw new Error("Fetch plan not found");

  const tasks = plan.tasks;
  const planned = tasks.length;
  const completed = tasks.filter((t) => t.status === "COMPLETED").length;
  const failed = tasks.filter((t) => t.status === "FAILED").length;
  const running = tasks.find((t) => t.status === "RUNNING");
  const rawResults = tasks.reduce((s, t) => s + t.rawCount, 0);
  const validated = tasks.reduce((s, t) => s + t.validatedCount, 0);
  const ready = (planResults.get(planId) || []).length;

  return {
    planId,
    status: plan.status,
    plannedSearches: planned,
    completedSearches: completed,
    failedSearches: failed,
    rawResultsFound: rawResults,
    jobPagesValidated: validated,
    recordsReadyForFiltering: ready,
    currentSource: running?.source || null,
    currentState: running?.state || null,
    currentJobTitle: running?.jobTitle || null,
    errors: tasks
      .filter((t) => t.errorMessage)
      .map((t) => ({
        taskId: t.id,
        source: t.source,
        state: t.state,
        jobTitle: t.jobTitle,
        error: t.errorMessage,
      })),
    tasks: tasks.map((t) => ({
      id: t.id,
      source: t.source,
      state: t.state,
      jobTitle: t.jobTitle,
      status: t.status,
      rawCount: t.rawCount,
      validatedCount: t.validatedCount,
      errorMessage: t.errorMessage,
    })),
  };
}

/**
 * Send validated fetched jobs into the shared filtering engine per profile.
 */
export async function sendFetchToFilter(opts: {
  planId: string;
  profileIds?: string[];
  userId?: string | null;
}) {
  const plan = await prisma.fetchPlan.findUnique({
    where: { id: opts.planId },
  });
  if (!plan) throw new Error("Fetch plan not found");

  const profileIds: string[] =
    opts.profileIds || JSON.parse(plan.profilesJson);
  const sources: string[] = JSON.parse(plan.sourcesJson);
  const jobs = planResults.get(opts.planId) || [];

  const { createFreshBatch, runFilterOnBatch } = await import("../batch-service");

  const results = [];

  for (const profileId of profileIds) {
    const rows: FilterInputRow[] = jobs.map((j) => ({
      date: formatDisplayDate(j.postedDate),
      companyName: j.companyName,
      jobTitle: j.title,
      jobLink: j.url,
      checkbox: "",
      extraColumn: j.applicationMethodDetectedHow || "",
      source: j.source,
      state: j.state,
      sourceJobId: j.sourceJobId,
      applicationMethod: j.applicationMethod,
      pageStatus: j.pageStatus,
      fromFetch: true,
    }));

    const batch = await createFreshBatch({
      profileId,
      filename: `fetch-${opts.planId}`,
      rows,
      userId: opts.userId || null,
      type: "FETCH",
    });

    await prisma.fetchPlan.update({
      where: { id: opts.planId },
      data: { batchId: batch.id },
    });

    const filterResult = await runFilterOnBatch(batch.id, {
      selectedSources: sources,
      userId: opts.userId,
    });

    results.push({ profileId, batchId: batch.id, summary: filterResult.summary });
  }

  await writeAudit({
    userId: opts.userId,
    action: "FETCH_SEND_TO_FILTER",
    entityType: "FetchPlan",
    entityId: opts.planId,
    details: { profiles: profileIds.length, jobs: jobs.length },
  });

  return results;
}
