"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PageHeader, StatusBadge } from "@/components/ui";

const TABS = [
  { id: "", label: "All" },
  { id: "clean", label: "Clean" },
  { id: "review", label: "Needs review" },
  { id: "blocked", label: "Blocked" },
  { id: "duplicates", label: "Duplicates" },
  { id: "invalid", label: "Invalid" },
  { id: "fetch_errors", label: "Fetch errors" },
];

export default function BatchDetailPage() {
  const params = useParams<{ id: string }>();
  const [tab, setTab] = useState("clean");
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  async function load(nextTab = tab) {
    const q = nextTab ? `?tab=${nextTab}` : "";
    const res = await fetch(`/api/batches/${params.id}${q}`);
    setData(await res.json());
  }

  useEffect(() => {
    if (params.id) load();
  }, [params.id, tab]);

  async function runFilter() {
    setBusy(true);
    await fetch(`/api/batches/${params.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "filter" }),
    });
    setBusy(false);
    await load();
  }

  async function approve() {
    setBusy(true);
    const res = await fetch(`/api/batches/${params.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "approve",
        recordIds: selected.length ? selected : undefined,
      }),
    });
    const json = await res.json();
    setMessage(`Approved ${json.approvedCount} clean records into running database.`);
    setBusy(false);
    setSelected([]);
    await load();
  }

  async function exportCsv(type: "CLEAN" | "REJECTED" | "AUDIT") {
    const res = await fetch("/api/exports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchId: params.id, type }),
    });
    const json = await res.json();
    if (json.downloadUrl) window.location.href = json.downloadUrl;
  }

  async function resolveReview(recordId: string, resolution: "confirm_match" | "dismiss") {
    const record = data.records.find((r: any) => r.id === recordId);
    await fetch(`/api/batches/${params.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "resolve_review",
        recordId,
        resolution,
        companyId: record?.matchedCompanyId,
        alias: record ? JSON.parse(record.originalRowJson).companyName : undefined,
      }),
    });
    await load();
  }

  async function rejectRecord(recordId: string) {
    const reason = prompt("Rejection reason?") || "Operator rejected";
    await fetch(`/api/batches/${params.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "reject_record",
        recordId,
        reason,
        blockLater: false,
      }),
    });
    await load();
  }

  if (!data) return <div className="muted">Loading batch…</div>;
  if (data.error) return <div className="error-box">{data.error}</div>;

  const counts = data.counts || {};

  return (
    <div>
      <PageHeader
        title={`Batch review`}
        subtitle={`${data.batch.profile?.name || "No profile"} · ${data.batch.type} · ${data.batch.sourceFilename || ""}`}
        actions={
          <>
            {data.batch.status === "PENDING" || !data.batch.filteredAt ? (
              <button className="btn btn-primary" onClick={runFilter} disabled={busy}>
                Run filter
              </button>
            ) : null}
            <button className="btn btn-success" onClick={approve} disabled={busy}>
              Approve clean batch
            </button>
            <button className="btn" onClick={() => exportCsv("CLEAN")}>Export clean</button>
            <button className="btn" onClick={() => exportCsv("REJECTED")}>Export rejected</button>
            <button className="btn" onClick={() => exportCsv("AUDIT")}>Export audit</button>
          </>
        }
      />

      {message ? <div className="success-box" style={{ marginBottom: 16 }}>{message}</div> : null}

      <div className="grid-stats">
        {Object.entries(counts).map(([k, v]) => (
          <div className="stat" key={k}>
            <div className="stat-label">{k}</div>
            <div className="stat-value">{v as number}</div>
          </div>
        ))}
      </div>

      <div className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id || "all"}
            className={tab === t.id ? "tab active" : "tab"}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === "clean" && counts.CLEAN ? ` (${counts.CLEAN})` : ""}
            {t.id === "review" && counts.NEEDS_REVIEW ? ` (${counts.NEEDS_REVIEW})` : ""}
          </button>
        ))}
      </div>

      <div className="panel">
        {(data.records || []).length === 0 ? (
          <div className="empty">No records in this tab.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {tab === "clean" ? <th></th> : null}
                  <th>Company</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Reason</th>
                  <th>Match</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.records.map((r: any) => {
                  const row = JSON.parse(r.originalRowJson);
                  return (
                    <tr key={r.id}>
                      {tab === "clean" ? (
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.includes(r.id)}
                            disabled={r.approved || r.operatorRejected}
                            onChange={(e) => {
                              setSelected(
                                e.target.checked
                                  ? [...selected, r.id]
                                  : selected.filter((x) => x !== r.id)
                              );
                            }}
                          />
                        </td>
                      ) : null}
                      <td>
                        <div>{row.companyName}</div>
                        <div className="mono muted" style={{ fontSize: "0.7rem" }}>
                          {row.jobLink?.slice(0, 60)}
                        </div>
                      </td>
                      <td>{row.jobTitle}</td>
                      <td>
                        <StatusBadge status={r.resultStatus || "PENDING"} />
                        {r.approved ? <div className="muted" style={{ fontSize: "0.7rem" }}>approved</div> : null}
                        {r.operatorRejected ? <div className="muted" style={{ fontSize: "0.7rem" }}>rejected</div> : null}
                      </td>
                      <td style={{ maxWidth: 280 }}>{r.primaryReason || "—"}</td>
                      <td className="muted">
                        {r.matchedCompany?.canonicalName || "—"}
                        {r.matchConfidence != null
                          ? ` (${Math.round(r.matchConfidence * 100)}%)`
                          : ""}
                        {r.matchedList ? ` · ${r.matchedList}` : ""}
                      </td>
                      <td>
                        <div className="row">
                          {r.resultStatus === "NEEDS_REVIEW" ? (
                            <>
                              <button className="btn" onClick={() => resolveReview(r.id, "confirm_match")}>
                                Confirm alias
                              </button>
                              <button className="btn" onClick={() => resolveReview(r.id, "dismiss")}>
                                Dismiss
                              </button>
                            </>
                          ) : null}
                          {r.resultStatus === "CLEAN" && !r.approved && !r.operatorRejected ? (
                            <button className="btn btn-danger" onClick={() => rejectRecord(r.id)}>
                              Reject
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
