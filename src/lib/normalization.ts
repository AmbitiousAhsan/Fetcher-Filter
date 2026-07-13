import { LEGAL_SUFFIXES } from "./constants";

/**
 * Normalize a company name for matching only.
 * Preserves original separately for display/export.
 */
export function normalizeCompanyName(name: string): string {
  if (!name) return "";

  let s = name.toLowerCase().trim();

  // Collapse whitespace
  s = s.replace(/\s+/g, " ");

  // Standardize & / and
  s = s.replace(/\s+&\s+/g, " and ");
  s = s.replace(/&/g, " and ");

  // Remove surrounding punctuation / quotes
  s = s.replace(/^[\s"'`]+|[\s"'`]+$/g, "");

  // Remove punctuation except spaces and alphanumerics
  s = s.replace(/[.,/#!$%^*;:{}=_`~()[\]"']/g, " ");
  s = s.replace(/\s+/g, " ").trim();

  // Remove legal suffixes (as whole words, optionally with trailing period already stripped)
  const parts = s.split(" ");
  while (parts.length > 1) {
    const last = parts[parts.length - 1];
    if ((LEGAL_SUFFIXES as readonly string[]).includes(last)) {
      parts.pop();
    } else {
      break;
    }
  }

  return parts.join(" ").trim();
}

export function normalizeJobTitle(title: string): string {
  if (!title) return "";
  return title
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[.,/#!$%^*;:{}=_`~()[\]"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "ref",
  "refid",
  "from",
  "trk",
  "trackingid",
  "sid",
  "ikw",
  "vjk",
  "advn",
  "adgroupid",
  "campaignid",
]);

export type NormalizedLink = {
  normalizedUrl: string;
  sourceJobId: string | null;
  source: string | null;
};

/**
 * Normalize job links for deduplication.
 */
export function normalizeJobLink(rawUrl: string): NormalizedLink {
  if (!rawUrl || !rawUrl.trim()) {
    return { normalizedUrl: "", sourceJobId: null, source: null };
  }

  let urlStr = rawUrl.trim();

  // Mobile → standard conversions
  urlStr = urlStr
    .replace(/^https?:\/\/m\.indeed\.com/i, "https://www.indeed.com")
    .replace(/^https?:\/\/m\.ziprecruiter\.com/i, "https://www.ziprecruiter.com");

  try {
    const url = new URL(urlStr);
    url.hash = "";

    // Remove tracking params
    const keys = [...url.searchParams.keys()];
    for (const key of keys) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        url.searchParams.delete(key);
      }
    }

    // Detect source + extract job ID
    let source: string | null = null;
    let sourceJobId: string | null = null;
    const host = url.hostname.toLowerCase();

    if (host.includes("indeed.")) {
      source = "INDEED";
      sourceJobId =
        url.searchParams.get("jk") ||
        url.pathname.match(/\/viewjob.*?\/([a-f0-9]+)/i)?.[1] ||
        url.pathname.match(/jk=([a-f0-9]+)/i)?.[1] ||
        null;
      // Canonical indeed URL when we have jk
      if (sourceJobId) {
        return {
          normalizedUrl: `https://www.indeed.com/viewjob?jk=${sourceJobId}`,
          sourceJobId,
          source,
        };
      }
    } else if (host.includes("ziprecruiter.")) {
      source = "ZIPRECRUITER";
      sourceJobId =
        url.pathname.match(/\/jobs\/([a-zA-Z0-9_-]+)/)?.[1] || null;
    } else if (host.includes("simplyhired.")) {
      source = "SIMPLYHIRED";
      sourceJobId =
        url.pathname.match(/\/job\/([a-zA-Z0-9_-]+)/)?.[1] || null;
    } else if (host.includes("glassdoor.")) {
      source = "GLASSDOOR";
      sourceJobId =
        url.pathname.match(/JV_IC[^/]*\.htm/)?.[0] ||
        url.pathname.match(/jobListingId=(\d+)/)?.[1] ||
        null;
    }

    // Normalize: lowercase host, strip trailing slash
    url.hostname = url.hostname.toLowerCase();
    let normalized = url.toString();
    if (normalized.endsWith("/") && url.pathname !== "/") {
      normalized = normalized.slice(0, -1);
    }

    return { normalizedUrl: normalized, sourceJobId, source };
  } catch {
    // Malformed URL — return cleaned lowercase string for comparison
    return {
      normalizedUrl: urlStr.toLowerCase().split("#")[0].split("?")[0],
      sourceJobId: null,
      source: null,
    };
  }
}

export function isValidUrl(raw: string): boolean {
  if (!raw?.trim()) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Simple Dice coefficient similarity for fuzzy company matching.
 */
export function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const bigrams = (s: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      map.set(bg, (map.get(bg) || 0) + 1);
    }
    return map;
  };

  if (a.length < 2 || b.length < 2) {
    return a === b ? 1 : 0;
  }

  const aMap = bigrams(a);
  const bMap = bigrams(b);
  let intersection = 0;
  for (const [bg, count] of aMap) {
    intersection += Math.min(count, bMap.get(bg) || 0);
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

/** High-confidence fuzzy threshold for sending to manual review */
export const FUZZY_REVIEW_THRESHOLD = 0.82;
export const FUZZY_AUTO_THRESHOLD = 0.97; // still requires confirmed alias for auto-block
