"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/profiles", label: "Profiles" },
  { href: "/setup", label: "Setup docs" },
  { href: "/agencies", label: "Agencies" },
  { href: "/fetch", label: "Fetch" },
  { href: "/import", label: "Import" },
  { href: "/batches", label: "Batches" },
  { href: "/exports", label: "Exports" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">JF</span>
          <div>
            <div className="brand-name">Job Fetch & Filter</div>
            <div className="brand-phase">Phase 1</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={active ? "nav-link active" : "nav-link"}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle ? <p className="subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </header>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const tone = statusTone(status);
  return <span className={`badge badge-${tone}`}>{status}</span>;
}

function statusTone(status: string): string {
  if (status === "CLEAN" || status === "COMPLETED" || status === "APPROVED" || status === "ACTIVE")
    return "green";
  if (status === "NEEDS_REVIEW" || status === "FETCH_ERROR" || status === "PENDING" || status === "PROCESSING" || status === "RUNNING" || status === "PLANNED")
    return "yellow";
  if (status.startsWith("DUPLICATE")) return "gray";
  if (status.startsWith("BLOCKED") || status === "EXTERNAL_APPLY" || status.startsWith("INVALID") || status === "EXPIRED_OR_UNAVAILABLE" || status === "FAILED" || status === "SOURCE_NOT_SELECTED")
    return "red";
  return "gray";
}
