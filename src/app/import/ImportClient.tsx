"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui";

const LIST_TYPES = [
  { value: "FRESH", label: "Fresh leads (daily)" },
  { value: "CLOSED_CLIENT", label: "Closed clients" },
  { value: "HOT_LEAD", label: "Hot leads" },
  { value: "RUNNING", label: "Running database" },
  { value: "STAFFING_AGENCY", label: "Staffing agencies (global)" },
  { value: "JOB_TITLES", label: "Job titles" },
];

export default function ImportPage() {
  const search = useSearchParams();
  const router = useRouter();
  const [profiles, setProfiles] = useState<any[]>([]);
  const [listType, setListType] = useState(search.get("listType") || "FRESH");
  const [profileId, setProfileId] = useState(search.get("profileId") || "");
  const [mode, setMode] = useState(listType === "FRESH" ? "ADD" : "REPLACE");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/profiles")
      .then((r) => r.json())
      .then(setProfiles);
  }, []);

  useEffect(() => {
    setMode(listType === "FRESH" ? "ADD" : "REPLACE");
  }, [listType]);

  const needsProfile = listType !== "STAFFING_AGENCY";

  async function runPreview() {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    const form = new FormData();
    form.append("file", file);
    form.append("action", "preview");
    form.append("listType", listType);
    if (profileId) form.append("profileId", profileId);
    const res = await fetch("/api/imports", { method: "POST", body: form });
    const json = await res.json();
    if (json.error) setError(json.error);
    else setPreview(json);
    setBusy(false);
  }

  async function confirmImport(autoFilter = false) {
    if (!file) return;
    if (needsProfile && !profileId) {
      setError("Select a profile");
      return;
    }
    setBusy(true);
    setError("");
    const form = new FormData();
    form.append("file", file);
    form.append("action", "confirm");
    form.append("listType", listType);
    form.append("mode", mode);
    form.append("autoFilter", autoFilter ? "true" : "false");
    if (profileId) form.append("profileId", profileId);
    if (preview?.mapping) {
      form.append("mapping", JSON.stringify(preview.mapping));
    }
    const res = await fetch("/api/imports", { method: "POST", body: form });
    const json = await res.json();
    if (json.error) {
      setError(json.error);
      setBusy(false);
      return;
    }
    setResult(json);
    setBusy(false);
    if (json.batchId && listType === "FRESH" && autoFilter) {
      router.push(`/batches/${json.batchId}`);
    }
  }

  async function runFilterOnFresh() {
    if (!result?.batchId) return;
    setBusy(true);
    await fetch(`/api/batches/${result.batchId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "filter" }),
    });
    setBusy(false);
    router.push(`/batches/${result.batchId}`);
  }

  const mappingRows = useMemo(() => {
    if (!preview?.mapping) return [];
    return Object.entries(preview.mapping) as [string, string | null][];
  }, [preview]);

  return (
    <div>
      <PageHeader
        title="Import center"
        subtitle="Upload CSV files with Date, Company Name, Job Title, Job Link, Checkbox, Extra Column."
      />

      <div className="panel">
        <div className="form-grid">
          <div className="form-row">
            <label>List type</label>
            <select value={listType} onChange={(e) => setListType(e.target.value)}>
              {LIST_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>

          {needsProfile ? (
            <div className="form-row">
              <label>Profile</label>
              <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                <option value="">Select profile</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="form-row">
            <label>Import mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="REPLACE">Replace current list</option>
              <option value="ADD">Add new records</option>
              <option value="UPDATE">Update matching records</option>
            </select>
          </div>

          <div className="form-row">
            <label>CSV file</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setPreview(null);
                setResult(null);
              }}
            />
          </div>

          <div className="row">
            <button className="btn" onClick={runPreview} disabled={!file || busy}>
              Preview mapping
            </button>
          </div>
        </div>
      </div>

      {error ? <div className="error-box" style={{ marginBottom: 16 }}>{error}</div> : null}

      {preview ? (
        <div className="panel">
          <h2>Import preview</h2>
          <p className="muted">
            {preview.validRows} valid / {preview.totalRows} total rows · {preview.errors.length} errors · file: {preview.filename}
          </p>

          <h3 style={{ fontSize: "0.9rem", marginTop: 16 }}>Column mapping</h3>
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Mapped header</th>
                </tr>
              </thead>
              <tbody>
                {mappingRows.map(([field, header]) => (
                  <tr key={field}>
                    <td>{field}</td>
                    <td className={header ? "" : "muted"}>{header || "— not mapped —"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 style={{ fontSize: "0.9rem" }}>Sample valid rows</h3>
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Title</th>
                  <th>Link</th>
                </tr>
              </thead>
              <tbody>
                {(preview.sampleRows || []).map((r: any) => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td>
                    <td>{r.date}</td>
                    <td>{r.companyName}</td>
                    <td>{r.jobTitle}</td>
                    <td className="mono" style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }}>
                      {r.jobLink}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.errors?.length ? (
            <>
              <h3 style={{ fontSize: "0.9rem", color: "var(--red)" }}>Validation errors</h3>
              <div className="table-wrap" style={{ marginBottom: 16 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.errors.slice(0, 50).map((e: any) => (
                      <tr key={e.rowNumber}>
                        <td>{e.rowNumber}</td>
                        <td>{e.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}

          <div className="row">
            <button className="btn btn-primary" onClick={() => confirmImport(false)} disabled={busy}>
              Confirm import
            </button>
            {listType === "FRESH" ? (
              <button className="btn btn-success" onClick={() => confirmImport(true)} disabled={busy}>
                Confirm & run filter
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {result ? (
        <div className="panel">
          <div className="success-box">
            Import complete — accepted {result.accepted}, failed {result.failed}.
            {result.batchId ? ` Batch: ${result.batchId}` : ""}
          </div>
          {listType === "FRESH" && result.batchId && !result.filterSummary ? (
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn btn-primary" onClick={runFilterOnFresh} disabled={busy}>
                Run filter
              </button>
            </div>
          ) : null}
          {result.filterSummary ? (
            <p className="muted" style={{ marginTop: 12 }}>
              Filter summary: {JSON.stringify(result.filterSummary.counts)}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
