import { prisma } from "@/lib/db";
import { json, error } from "@/lib/api";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const profileId = searchParams.get("profileId");
  const status = searchParams.get("status");
  const limit = parseInt(searchParams.get("limit") || "50", 10);

  const batches = await prisma.batch.findMany({
    where: {
      ...(profileId ? { profileId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      profile: { select: { id: true, name: true } },
      _count: { select: { records: true } },
    },
  });

  return json(batches);
}
