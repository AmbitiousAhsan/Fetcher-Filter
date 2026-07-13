import { json, error, readJson } from "@/lib/api";
import { buildPreview, type ColumnMapping } from "@/lib/csv";
import { confirmReferenceImport } from "@/lib/import-service";
import { createFreshBatch, runFilterOnBatch } from "@/lib/batch-service";
import { getOrCreateDefaultAdmin } from "@/lib/audit";
import type { ImportMode, ListType } from "@/lib/constants";
import type { FilterInputRow } from "@/lib/filtering";

export async function POST(req: Request) {
  const contentType = req.headers.get("content-type") || "";

  // Multipart upload for preview
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    const action = String(form.get("action") || "preview");
    const listType = String(form.get("listType") || "") as ListType;
    const profileId = (form.get("profileId") as string) || null;
    const mode = String(form.get("mode") || "REPLACE") as ImportMode;
    const mappingJson = form.get("mapping");
    const autoFilter = String(form.get("autoFilter") || "false") === "true";

    if (!(file instanceof File)) return error("file is required");
    const text = await file.text();

    let mappingOverride: Partial<ColumnMapping> | undefined;
    if (mappingJson && typeof mappingJson === "string") {
      try {
        mappingOverride = JSON.parse(mappingJson);
      } catch {
        return error("Invalid mapping JSON");
      }
    }

    const preview = buildPreview(text, mappingOverride);

    if (action === "preview") {
      return json({
        filename: file.name,
        ...preview,
        sampleRows: preview.rows.slice(0, 20),
      });
    }

    if (action === "confirm") {
      const admin = await getOrCreateDefaultAdmin();

      if (listType === "FRESH") {
        if (!profileId) return error("profileId required for fresh upload");
        const rows: FilterInputRow[] = preview.rows.map((r) => ({
          date: r.date,
          companyName: r.companyName,
          jobTitle: r.jobTitle,
          jobLink: r.jobLink,
          checkbox: r.checkbox,
          extraColumn: r.extraColumn,
          source: "CSV",
          fromFetch: false,
          rowNumber: r.rowNumber,
        }));

        const batch = await createFreshBatch({
          profileId,
          filename: file.name,
          rows,
          userId: admin.id,
        });

        let filterSummary = null;
        if (autoFilter) {
          const result = await runFilterOnBatch(batch.id, { userId: admin.id });
          filterSummary = result.summary;
        }

        return json({
          batchId: batch.id,
          accepted: preview.validRows,
          failed: preview.errors.length,
          errors: preview.errors,
          filterSummary,
        });
      }

      if (!listType) return error("listType is required");

      const result = await confirmReferenceImport({
        listType,
        profileId,
        mode: mode || "REPLACE",
        filename: file.name,
        rows: preview.rows,
        errors: preview.errors,
        userId: admin.id,
      });

      return json({ ...result, errors: preview.errors, mapping: preview.mapping });
    }

    return error("Unknown action");
  }

  // JSON confirm with pre-parsed rows
  const body = await readJson<{
    action: string;
    listType: ListType;
    profileId: string | null;
    mode: ImportMode;
    filename: string;
    csvText: string;
    mapping?: Partial<ColumnMapping>;
  }>(req);

  if (body.action === "preview") {
    const preview = buildPreview(body.csvText, body.mapping);
    return json({ filename: body.filename, ...preview, sampleRows: preview.rows.slice(0, 20) });
  }

  return error("Unsupported content type or action");
}
