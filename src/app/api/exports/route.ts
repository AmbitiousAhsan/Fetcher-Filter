import { json, error, readJson } from "@/lib/api";
import { exportBatchCsv } from "@/lib/batch-service";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const batchId = searchParams.get("batchId");
  const exportId = searchParams.get("id");
  const type = (searchParams.get("type") || "CLEAN") as
    | "CLEAN"
    | "REJECTED"
    | "AUDIT";

  if (exportId) {
    const rec = await prisma.exportRecord.findUnique({ where: { id: exportId } });
    if (!rec) return error("Export not found", 404);
    return new Response(rec.content, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${rec.filename}"`,
      },
    });
  }

  if (!batchId) {
    const list = await prisma.exportRecord.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        batchId: true,
        profileId: true,
        exportType: true,
        filename: true,
        rowCount: true,
        createdAt: true,
      },
    });
    return json(list);
  }

  const rec = await exportBatchCsv(batchId, type);
  return new Response(rec.content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${rec.filename}"`,
    },
  });
}

export async function POST(req: Request) {
  const body = await readJson<{
    batchId: string;
    type: "CLEAN" | "REJECTED" | "AUDIT";
  }>(req);
  if (!body.batchId) return error("batchId required");
  const rec = await exportBatchCsv(body.batchId, body.type || "CLEAN");
  return json({
    id: rec.id,
    filename: rec.filename,
    rowCount: rec.rowCount,
    downloadUrl: `/api/exports?id=${rec.id}`,
  });
}
