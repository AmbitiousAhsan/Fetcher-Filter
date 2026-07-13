import Papa from "papaparse";
import type { CsvRow, ImportMode, ListType } from "./constants";
import { isValidUrl } from "./normalization";
import { parseFlexibleDate } from "./dates";

export type ColumnMapping = {
  date: string | null;
  companyName: string | null;
  jobTitle: string | null;
  jobLink: string | null;
  checkbox: string | null;
  extraColumn: string | null;
};

export type ImportError = {
  rowNumber: number;
  reason: string;
  raw: Record<string, string>;
};

export type ParsedCsvPreview = {
  headers: string[];
  mapping: ColumnMapping;
  rows: CsvRow[];
  errors: ImportError[];
  totalRows: number;
  validRows: number;
};

const HEADER_ALIASES: Record<keyof ColumnMapping, string[]> = {
  date: ["date", "posted date", "posted", "job date", "lead date", "record date"],
  companyName: ["company name", "company", "employer", "organization", "org"],
  jobTitle: ["job title", "title", "position", "role", "job"],
  jobLink: ["job link", "link", "url", "job url", "apply link", "job url link"],
  checkbox: ["checkbox", "check", "flag", "selected", "apply"],
  extraColumn: ["extra column", "extra", "notes", "note", "comments", "comment"],
};

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

export function detectColumnMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map((h) => ({
    original: h,
    norm: normalizeHeader(h),
  }));

  const mapping: ColumnMapping = {
    date: null,
    companyName: null,
    jobTitle: null,
    jobLink: null,
    checkbox: null,
    extraColumn: null,
  };

  const used = new Set<string>();

  for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [
    keyof ColumnMapping,
    string[],
  ][]) {
    for (const alias of aliases) {
      const match = normalized.find(
        (h) => !used.has(h.original) && h.norm === alias
      );
      if (match) {
        mapping[field] = match.original;
        used.add(match.original);
        break;
      }
    }
  }

  // Assign leftover columns: first unused → checkbox, second → extra
  const leftovers = headers.filter((h) => !used.has(h));
  if (!mapping.checkbox && leftovers.length > 0) {
    // only auto-assign leftover if we already have core 4
    if (
      mapping.date &&
      mapping.companyName &&
      mapping.jobTitle &&
      mapping.jobLink
    ) {
      // Prefer not to steal if headers look like core names — already handled
    }
  }

  return mapping;
}

export function parseCsvText(text: string): {
  headers: string[];
  data: Record<string, string>[];
} {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });

  const headers = result.meta.fields || [];
  const data = (result.data || []).filter((row) =>
    Object.values(row).some((v) => String(v ?? "").trim() !== "")
  );

  return { headers, data };
}

export function applyMapping(
  data: Record<string, string>[],
  mapping: ColumnMapping
): { rows: CsvRow[]; errors: ImportError[] } {
  const rows: CsvRow[] = [];
  const errors: ImportError[] = [];
  const seenInFile = new Set<string>();

  data.forEach((raw, idx) => {
    const rowNumber = idx + 2; // header is row 1
    const get = (key: string | null) =>
      key ? String(raw[key] ?? "").trim() : "";

    const date = get(mapping.date);
    const companyName = get(mapping.companyName);
    const jobTitle = get(mapping.jobTitle);
    const jobLink = get(mapping.jobLink);
    const checkbox = get(mapping.checkbox);
    const extraColumn = get(mapping.extraColumn);

    const reasons: string[] = [];

    if (!companyName) reasons.push("Company name is empty");
    if (!jobTitle) reasons.push("Job title is empty");
    if (!jobLink) reasons.push("Job link is empty");
    else if (!isValidUrl(jobLink)) reasons.push("Job link is malformed");
    if (!date) reasons.push("Date is empty");
    else if (!parseFlexibleDate(date)) reasons.push("Date cannot be parsed");

    const dedupeKey = [
      date.toLowerCase(),
      companyName.toLowerCase(),
      jobTitle.toLowerCase(),
      jobLink.toLowerCase(),
      checkbox.toLowerCase(),
      extraColumn.toLowerCase(),
    ].join("|");

    if (seenInFile.has(dedupeKey)) {
      reasons.push("Full duplicate of another row in the same file");
    } else {
      seenInFile.add(dedupeKey);
    }

    if (reasons.length > 0) {
      errors.push({ rowNumber, reason: reasons.join("; "), raw });
      return;
    }

    rows.push({
      date,
      companyName,
      jobTitle,
      jobLink,
      checkbox,
      extraColumn,
      rowNumber,
    });
  });

  return { rows, errors };
}

export function buildPreview(
  text: string,
  mappingOverride?: Partial<ColumnMapping>
): ParsedCsvPreview {
  const { headers, data } = parseCsvText(text);
  const detected = detectColumnMapping(headers);
  const mapping: ColumnMapping = { ...detected, ...mappingOverride };
  const { rows, errors } = applyMapping(data, mapping);

  return {
    headers,
    mapping,
    rows,
    errors,
    totalRows: data.length,
    validRows: rows.length,
  };
}

export function rowsToCsv(
  rows: Record<string, string | number | boolean | null | undefined>[],
  columns: string[]
): string {
  return Papa.unparse({
    fields: columns,
    data: rows.map((r) => columns.map((c) => r[c] ?? "")),
  });
}

export type ImportContext = {
  listType: ListType;
  profileId: string | null;
  mode: ImportMode;
  filename: string;
  userId: string | null;
};
