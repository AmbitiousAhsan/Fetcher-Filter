import { prisma } from "./db";
import {
  normalizeCompanyName,
  stringSimilarity,
  FUZZY_REVIEW_THRESHOLD,
} from "./normalization";

export type CompanyMatch =
  | {
      type: "exact" | "alias";
      companyId: string;
      canonicalName: string;
      normalizedName: string;
      confidence: number;
    }
  | {
      type: "fuzzy";
      companyId: string;
      canonicalName: string;
      normalizedName: string;
      confidence: number;
    }
  | {
      type: "none";
      companyId: null;
      canonicalName: null;
      normalizedName: string;
      confidence: 0;
    };

/**
 * Find or create a company by original name.
 * Matching order: exact normalized → confirmed alias → fuzzy (review only).
 */
export async function findCompanyMatch(
  originalName: string
): Promise<CompanyMatch> {
  const normalized = normalizeCompanyName(originalName);
  if (!normalized) {
    return {
      type: "none",
      companyId: null,
      canonicalName: null,
      normalizedName: "",
      confidence: 0,
    };
  }

  const exact = await prisma.company.findUnique({
    where: { normalizedName: normalized },
  });
  if (exact) {
    return {
      type: "exact",
      companyId: exact.id,
      canonicalName: exact.canonicalName,
      normalizedName: exact.normalizedName,
      confidence: 1,
    };
  }

  const alias = await prisma.companyAlias.findUnique({
    where: { normalizedAlias: normalized },
    include: { company: true },
  });
  if (alias) {
    return {
      type: "alias",
      companyId: alias.companyId,
      canonicalName: alias.company.canonicalName,
      normalizedName: alias.company.normalizedName,
      confidence: 1,
    };
  }

  // Fuzzy against existing companies (limit scan for Phase 1; OK up to ~100k with care)
  // Use a prefix/substring prefilter when possible
  const candidates = await prisma.company.findMany({
    take: 5000,
    orderBy: { updatedAt: "desc" },
  });

  let best: { company: (typeof candidates)[0]; score: number } | null = null;
  for (const c of candidates) {
    const score = stringSimilarity(normalized, c.normalizedName);
    if (!best || score > best.score) {
      best = { company: c, score };
    }
  }

  // Also check aliases for fuzzy
  const aliasCandidates = await prisma.companyAlias.findMany({
    take: 5000,
    include: { company: true },
    orderBy: { createdAt: "desc" },
  });
  for (const a of aliasCandidates) {
    const score = stringSimilarity(normalized, a.normalizedAlias);
    if (!best || score > best.score) {
      best = { company: a.company, score };
    }
  }

  if (best && best.score >= FUZZY_REVIEW_THRESHOLD) {
    return {
      type: "fuzzy",
      companyId: best.company.id,
      canonicalName: best.company.canonicalName,
      normalizedName: best.company.normalizedName,
      confidence: best.score,
    };
  }

  return {
    type: "none",
    companyId: null,
    canonicalName: null,
    normalizedName: normalized,
    confidence: 0,
  };
}

export async function findOrCreateCompany(originalName: string) {
  const normalized = normalizeCompanyName(originalName);
  const existing = await prisma.company.findUnique({
    where: { normalizedName: normalized },
  });
  if (existing) return existing;

  const aliasHit = await prisma.companyAlias.findUnique({
    where: { normalizedAlias: normalized },
    include: { company: true },
  });
  if (aliasHit) return aliasHit.company;

  return prisma.company.create({
    data: {
      canonicalName: originalName.trim(),
      normalizedName: normalized,
    },
  });
}

export async function addCompanyAlias(opts: {
  companyId: string;
  alias: string;
  source?: string;
  confirmedById?: string | null;
}) {
  const normalizedAlias = normalizeCompanyName(opts.alias);
  return prisma.companyAlias.upsert({
    where: { normalizedAlias },
    create: {
      companyId: opts.companyId,
      alias: opts.alias.trim(),
      normalizedAlias,
      source: opts.source || "MANUAL",
      confirmedById: opts.confirmedById || null,
    },
    update: {
      companyId: opts.companyId,
      alias: opts.alias.trim(),
      source: opts.source || "MANUAL",
      confirmedById: opts.confirmedById || null,
    },
  });
}
