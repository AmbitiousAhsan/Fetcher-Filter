"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { PageHeader, StatusBadge } from "@/components/ui";

export default function ProfileDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [newTitle, setNewTitle] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch(`/api/profiles/${params.id}`);
    setData(await res.json());
  }

  useEffect(() => {
    if (params.id) load();
  }, [params.id]);

  async function markEmpty(list: "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING") {
    await fetch(`/api/profiles/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markEmpty: list }),
    });
    setMessage(`${list} marked as intentionally empty.`);
    await load();
  }

  async function addTitle() {
    if (!newTitle.trim()) return;
    await fetch(`/api/profiles/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobTitles: [{ title: newTitle, active: true }] }),
    });
    setNewTitle("");
    await load();
  }

  async function archive() {
    await fetch(`/api/profiles/${params.id}`, { method: "DELETE" });
    window.location.href = "/profiles";
  }

  if (!data || data.error) {
    return <div className="muted">Loading profile…</div>;
  }

  return (
    <div>
      <PageHeader
        title={data.name}
        subtitle={
          data.readiness?.ready
            ? "Ready for filtering"
            : `Missing: ${(data.readiness?.missing || []).join("; ")}`
        }
        actions={
          <>
            <Link className="btn btn-primary" href={`/setup?profileId=${data.id}`}>
              Setup documents
            </Link>
            <Link className="btn" href={`/fetch?profileId=${data.id}`}>
              Fetch jobs
            </Link>
            <button className="btn btn-danger" onClick={archive}>
              Archive
            </button>
          </>
        }
      />

      {message ? <div className="success-box" style={{ marginBottom: 16 }}>{message}</div> : null}

      <div className="grid-stats">
        <div className="stat">
          <div className="stat-label">Closed clients</div>
          <div className="stat-value">{data.counts.closedClients}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Hot leads</div>
          <div className="stat-value">{data.counts.hotLeads}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Running</div>
          <div className="stat-value">{data.counts.running}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Job titles</div>
          <div className="stat-value">{data.counts.jobTitles}</div>
        </div>
      </div>

      <div className="panel">
        <h2>Setup checklists</h2>
        <div className="stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Closed clients {data.closedClientsInitialized ? <StatusBadge status="ACTIVE" /> : <StatusBadge status="PENDING" />}</span>
            <div className="row">
              <Link className="btn" href={`/import?profileId=${data.id}&listType=CLOSED_CLIENT`}>Upload CSV</Link>
              <button className="btn" onClick={() => markEmpty("CLOSED_CLIENT")}>Mark empty</button>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Hot leads {data.hotLeadsInitialized ? <StatusBadge status="ACTIVE" /> : <StatusBadge status="PENDING" />}</span>
            <div className="row">
              <Link className="btn" href={`/import?profileId=${data.id}&listType=HOT_LEAD`}>Upload CSV</Link>
              <button className="btn" onClick={() => markEmpty("HOT_LEAD")}>Mark empty</button>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Running database {data.runningDbInitialized ? <StatusBadge status="ACTIVE" /> : <StatusBadge status="PENDING" />}</span>
            <div className="row">
              <Link className="btn" href={`/import?profileId=${data.id}&listType=RUNNING`}>Upload CSV</Link>
              <button className="btn" onClick={() => markEmpty("RUNNING")}>Mark empty</button>
            </div>
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>Job titles</h2>
        <div className="row" style={{ marginBottom: 12 }}>
          <input
            placeholder="Add job title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            style={{ maxWidth: 360 }}
          />
          <button className="btn btn-primary" onClick={addTitle}>Add</button>
        </div>
        <div className="chip-grid">
          {data.jobTitles.map((t: any) => (
            <span key={t.id} className={t.active ? "chip selected" : "chip"}>
              {t.title}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
