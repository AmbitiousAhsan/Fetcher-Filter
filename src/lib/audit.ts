import { prisma } from "./db";

export async function writeAudit(opts: {
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: unknown;
}) {
  return prisma.auditLog.create({
    data: {
      userId: opts.userId || null,
      action: opts.action,
      entityType: opts.entityType || null,
      entityId: opts.entityId || null,
      detailsJson: opts.details != null ? JSON.stringify(opts.details) : null,
    },
  });
}

export async function getOrCreateDefaultAdmin() {
  const existing = await prisma.user.findFirst({
    where: { role: "ADMINISTRATOR" },
  });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      name: "System Admin",
      email: "admin@jobfetch.local",
      role: "ADMINISTRATOR",
    },
  });
}
