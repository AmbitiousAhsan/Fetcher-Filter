"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader, StatusBadge } from "@/components/ui";

type Dashboard = {
  profiles: { id: string; name: string }[];
  latestBatches: {
    id: string;
    type: string;
    status: string;
    profile?: string;
    createdAt: string;
    total: number;
    clean: number;
    blocked: number;
    review: number;
    duplicates: number;
  }[];
  fetchPlans: { id: string; status: string; createdAt: string }[];
  exports: {
    id: string;
    filename: string;
    exportType: string;
    rowCount: number;
    createdAt: string;
  }[];
  staffingCount: number;
};

export default function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch("/api/dashboard");
    setData(await res.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function seed() {
    setSeeding(true);
    setMessage("");
    const res = await fetch("/api/seed", { method: "POST" });
    const json = await res.json();
    setMessage(json.ok ? "Sample data loaded." : json.error || "Seed failed");
    setSeeding(false);
    await load();
  }

  if (!data) {
    return <div className="muted">Loading dashboard…</div>;
  }

  const cleanTotal = data.latestBatches.reduce((s, b) => s + b.clean, 0);
  const blockedTotal = data.latestBatches.reduce((s, b) => s + b.blocked, 0);
  const reviewTotal = data.latestBatches.reduce((s, b) => s + b.review, 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Setup documents → Fetch → Filter → Review → Export"
        actions={
          <>
            <button className="btn" onClick={seed} disabled={seeding}>
              {seeding ? "Seeding…" : "Load sample data"}
            </button>
            <Link className="btn" href="/setup">
              Setup documents
            </Link>
            <Link className="btn btn-primary" href="/fetch">
              Fetch jobs
            </Link>
          </>
        }
      />

      {message ? <div className="success-box" style={{ marginBottom: 16 }}>{message}</div> : null}

      <div className="grid-stats">
        <div className="stat">
          <div className="stat-label">Profiles</div>
          <div className="stat-value">{data.profiles.length}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Clean (recent)</div>
          <div className="stat-value" style={{ color: "var(--green)" }}>{cleanTotal}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Blocked (recent)</div>
          <div className="stat-value" style={{ color: "var(--red)" }}>{blockedTotal}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Needs review</div>
          <div className="stat-value" style={{ color: "var(--yellow)" }}>{reviewTotal}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Staffing agencies</div>
          <div className="stat-value">{data.staffingCount}</div>
        </div>
      </div>

      <div className="panel">
        <h2>Profiles</h2>
        {data.profiles.length === 0 ? (
          <div className="empty">
            No profiles yet.{" "}
            <Link href="/profiles" style={{ color: "var(--accent)" }}>
              Create one
            </Link>{" "}
            or load sample data.
          </div>
        ) : (
          <div className="chip-grid">
            {data.profiles.map((p) => (
              <Link key={p.id} href={`/profiles/${p.id}`} className="chip selected">
                {p.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Latest batches</h2>
        {data.latestBatches.length === 0 ? (
          <div className="empty">No filter batches yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Profile</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Clean</th>
                  <th>Blocked</th>
                  <th>Review</th>
                  <th>Total</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.latestBatches.map((b) => (
                  <tr key={b.id}>
                    <td>{b.profile || "—"}</td>
                    <td>{b.type}</td>
                    <td><StatusBadge status={b.status} /></td>
                    <td>{b.clean}</td>
                    <td>{b.blocked}</td>
                    <td>{b.review}</td>
                    <td>{b.total}</td>
                    <td>
                      <Link href={`/batches/${b.id}`} style={{ color: "var(--accent)" }}>
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Fetch status</h2>
        {data.fetchPlans.length === 0 ? (
          <div className="empty">
            No fetch plans. <Link href="/fetch" style={{ color: "var(--accent)" }}>Open fetch planner</Link>
          </div>
        ) : (
          <div className="stack">
            {data.fetchPlans.map((p) => (
              <div key={p.id} className="row" style={{ justifyContent: "space-between" }}>
                <span className="mono">{p.id.slice(0, 10)}…</span>
                <StatusBadge status={p.status} />
                <span className="muted">{new Date(p.createdAt).toLocaleString()}</span>
                <Link href={`/fetch?planId=${p.id}`} style={{ color: "var(--accent)" }}>
                  Open
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Recent exports</h2>
        {data.exports.length === 0 ? (
          <div className="empty">No exports yet.</div>
        ) : (
          <div className="stack">
            {data.exports.map((e) => (
              <div key={e.id} className="row" style={{ justifyContent: "space-between" }}>
                <span>{e.filename}</span>
                <StatusBadge status={e.exportType} />
                <span className="muted">{e.rowCount} rows</span>
                <a href={`/api/exports?id=${e.id}`} style={{ color: "var(--accent)" }}>
                  Download
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
