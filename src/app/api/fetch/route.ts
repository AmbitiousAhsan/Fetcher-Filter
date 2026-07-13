import { json, error, readJson } from "@/lib/api";
import {
  createFetchPlan,
  startFetchPlan,
  pauseFetchPlan,
  retryFailedTasks,
  getFetchProgress,
  sendFetchToFilter,
} from "@/lib/fetch/planner";
import { getOrCreateDefaultAdmin } from "@/lib/audit";
import type { JobSource } from "@/lib/constants";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const planId = searchParams.get("planId");
  if (planId) {
    return json(await getFetchProgress(planId));
  }
  const plans = await prisma.fetchPlan.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return json(plans);
}

export async function POST(req: Request) {
  const body = await readJson<{
    action:
      | "create"
      | "start"
      | "pause"
      | "resume"
      | "retry"
      | "progress"
      | "send_to_filter";
    planId?: string;
    profileIds?: string[];
    states?: string[];
    titles?: string[];
    sources?: JobSource[];
    postingAgeDays?: number;
    maxResults?: number;
  }>(req);

  const admin = await getOrCreateDefaultAdmin();

  if (body.action === "create") {
    if (
      !body.profileIds?.length ||
      !body.states?.length ||
      !body.titles?.length ||
      !body.sources?.length
    ) {
      return error("profiles, states, titles, and sources are required");
    }
    const result = await createFetchPlan({
      profileIds: body.profileIds,
      states: body.states,
      titles: body.titles,
      sources: body.sources,
      postingAgeDays: body.postingAgeDays,
      maxResults: body.maxResults,
      createdById: admin.id,
    });
    return json(result, 201);
  }

  if (!body.planId) return error("planId required");

  if (body.action === "start" || body.action === "resume") {
    return json(await startFetchPlan(body.planId));
  }
  if (body.action === "pause") {
    return json(await pauseFetchPlan(body.planId));
  }
  if (body.action === "retry") {
    return json(await retryFailedTasks(body.planId));
  }
  if (body.action === "progress") {
    return json(await getFetchProgress(body.planId));
  }
  if (body.action === "send_to_filter") {
    return json(
      await sendFetchToFilter({
        planId: body.planId,
        profileIds: body.profileIds,
        userId: admin.id,
      })
    );
  }

  return error("Unknown action");
}
