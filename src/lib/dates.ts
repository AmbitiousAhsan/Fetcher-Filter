import { parse, isValid, format, subDays } from "date-fns";

const DATE_FORMATS = [
  "yyyy-MM-dd",
  "MM/dd/yyyy",
  "M/d/yyyy",
  "MM-dd-yyyy",
  "M-d-yyyy",
  "dd/MM/yyyy",
  "yyyy/MM/dd",
  "MMM d, yyyy",
  "MMMM d, yyyy",
  "M/d/yy",
  "MM/dd/yy",
];

/**
 * Parse flexible date strings from CSV or source labels.
 */
export function parseFlexibleDate(
  raw: string,
  referenceDate: Date = new Date()
): Date | null {
  if (!raw?.trim()) return null;
  const text = raw.trim();

  // Relative labels from job boards
  const lower = text.toLowerCase();
  if (lower === "today" || lower === "just posted" || lower === "0 days ago") {
    return referenceDate;
  }
  if (lower === "yesterday" || lower === "1 day ago") {
    return subDays(referenceDate, 1);
  }
  const daysAgo = lower.match(/^(\d+)\s+days?\s+ago$/);
  if (daysAgo) {
    return subDays(referenceDate, parseInt(daysAgo[1], 10));
  }
  if (lower === "30+ days ago" || lower.includes("+ days ago")) {
    return subDays(referenceDate, 31);
  }

  // ISO / native
  const native = new Date(text);
  if (isValid(native) && !Number.isNaN(native.getTime()) && text.length >= 8) {
    // Avoid misparsing bare numbers
    if (text.includes("-") || text.includes("/") || text.includes(",")) {
      return native;
    }
  }

  for (const fmt of DATE_FORMATS) {
    try {
      const d = parse(text, fmt, referenceDate);
      if (isValid(d)) return d;
    } catch {
      // continue
    }
  }

  return null;
}

export function formatDisplayDate(d: Date | null | undefined): string {
  if (!d) return "";
  return format(d, "yyyy-MM-dd");
}

export function isWithinDays(d: Date, days: number, from: Date = new Date()): boolean {
  const cutoff = subDays(from, days);
  return d >= cutoff;
}
