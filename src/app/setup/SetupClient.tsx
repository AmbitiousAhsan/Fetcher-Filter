"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageHeader, StatusBadge } from "@/components/ui";

type Profile = {
  id: string;
  name: string;
  ready?: boolean;
  missing?: string[];
  closedClientsInitialized?: boolean;
  hotLeadsInitialized?: boolean;
  runningDbInitialized?: boolean;
  counts?: {
    closedClients: number;
    hotLeads: number;
    running: number;
    jobTitles: number;
  };
  readiness?: { ready: boolean; missing: string[] };
};

type DocKey = "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING" | "STAFFING_AGENCY";

const DOCS: {
  key: DocKey;
  title: string;
  blurb: string;
  profileScoped: boolean;
}[] = [
  {
    key: "CLOSED_CLIENT",
    title: "1. Closed clients",
    blurb: "Companies already in an active or completed relationship — blocked for this profile.",
    profileScoped: true,
  },
  {
    key: "HOT_LEAD",
    title: "2. Hot leads",
    blurb: "Companies in an active sales process — blocked for this profile.",
    profileScoped: true,
  },
  {
    key: "RUNNING",
    title: "3. Running database",
    blurb: "Jobs/companies already processed for this profile (60-day active history).",
    profileScoped: true,
  },
  {
    key: "STAFFING_AGENCY",
    title: "4. Staffing & recruitment agencies",
    blurb: "Shared list — blocked for every profile. Upload once for the whole system.",
    profileScoped: false,
  },
];

export default function SetupClient() {
  const search = useSearchParams();
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState(search.get("profileId") || "");
  const [detail, setDetail] = useState<Profile | null>(null);
  const [staffingCount, setStaffingCount] = useState(0);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [activeDoc, setActiveDoc] = useState<DocKey>("CLOSED_CLIENT");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState("REPLACE");
  const [preview, setPreview] = useState<any>(null);

  async function loadProfiles() {
    const res = await fetch("/api/profiles");
    const json = await res.json();
    if (Array.isArray(json)) {
      setProfiles(json);
      if (!profileId && json[0]) setProfileId(json[0].id);
    }
  }

  async function loadDetail(id: string) {
    if (!id) {
      setDetail(null);
      return;
    }
    const res = await fetch(`/api/profiles/${id}`);
    const json = await res.json();
    if (!json.error) setDetail(json);
  }

  async function loadStaffing() {
    const res = await fetch("/api/lists?type=STAFFING_AGENCY");
    const json = await res.json();
    setStaffingCount(Array.isArray(json) ? json.length : 0);
  }

  useEffect(() => {
    loadProfiles();
    loadStaffing();
  }, []);

  useEffect(() => {
    if (profileId) loadDetail(profileId);
  }, [profileId]);

  const docStatus = useMemo(() => {
    return {
      CLOSED_CLIENT: !!detail?.closedClientsInitialized,
      HOT_LEAD: !!detail?.hotLeadsInitialized,
      RUNNING: !!detail?.runningDbInitialized,
      STAFFING_AGENCY: staffingCount > 0,
    };
  }, [detail, staffingCount]);

  const ready =
    !!detail?.readiness?.ready ||
    (!!docStatus.CLOSED_CLIENT &&
      !!docStatus.HOT_LEAD &&
      !!docStatus.RUNNING &&
      !!docStatus.STAFFING_AGENCY &&
      (detail?.counts?.jobTitles || 0) > 0);

  async function createProfile(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("Enter a profile name.");
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed, copyDefaultTitles: true }),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok || json.error) {
      setError(json.error || "Create failed");
      return;
    }
    setNewName("");
    setProfileId(json.id);
    setMessage(`Profile “${json.name}” created. Upload the four documents below.`);
    await loadProfiles();
    await loadDetail(json.id);
    router.replace(`/setup?profileId=${json.id}`);
  }

  async function markEmpty(list: "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING") {
    if (!profileId) return;
    setBusy(true);
    await fetch(`/api/profiles/${profileId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markEmpty: list }),
    });
    setBusy(false);
    setMessage(`${list.replace(/_/g, " ").toLowerCase()} marked empty for this profile.`);
    await loadDetail(profileId);
    await loadProfiles();
  }

  async function previewFile() {
    if (!file) return;
    setBusy(true);
    setError("");
    setPreview(null);
    const form = new FormData();
    form.append("file", file);
    form.append("action", "preview");
    form.append("listType", activeDoc);
    if (profileId) form.append("profileId", profileId);
    const res = await fetch("/api/imports", { method: "POST", body: form });
    const json = await res.json();
    setBusy(false);
    if (json.error) setError(json.error);
    else setPreview(json);
  }

  async function confirmUpload() {
    if (!file) return;
    if (activeDoc !== "STAFFING_AGENCY" && !profileId) {
      setError("Select a profile first.");
      return;
    }
    setBusy(true);
    setError("");
    const form = new FormData();
    form.append("file", file);
    form.append("action", "confirm");
    form.append("listType", activeDoc);
    form.append("mode", mode);
    if (profileId) form.append("profileId", profileId);
    if (preview?.mapping) form.append("mapping", JSON.stringify(preview.mapping));
    const res = await fetch("/api/imports", { method: "POST", body: form });
    const json = await res.json();
    setBusy(false);
    if (json.error) {
      setError(json.error);
      return;
    }
    setMessage(
      `Uploaded ${json.accepted} rows into ${activeDoc.replace(/_/g, " ").toLowerCase()} (${json.failed || 0} invalid skipped).`
    );
    setFile(null);
    setPreview(null);
    await loadDetail(profileId);
    await loadStaffing();
    await loadProfiles();

    // Advance to next incomplete doc
    const order: DocKey[] = ["CLOSED_CLIENT", "HOT_LEAD", "RUNNING", "STAFFING_AGENCY"];
    const next = order.find((k) => {
      if (k === activeDoc) return false;
      if (k === "STAFFING_AGENCY") return staffingCount === 0 && activeDoc !== "STAFFING_AGENCY";
      if (!detail) return false;
      if (k === "CLOSED_CLIENT") return !detail.closedClientsInitialized && activeDoc !== "CLOSED_CLIENT";
      if (k === "HOT_LEAD") return !detail.hotLeadsInitialized;
      if (k === "RUNNING") return !detail.runningDbInitialized;
      return false;
    });
    // Refresh detail then pick next
    if (profileId) {
      const d = await fetch(`/api/profiles/${profileId}`).then((r) => r.json());
      const sCount = await fetch("/api/lists?type=STAFFING_AGENCY")
        .then((r) => r.json())
        .then((j) => (Array.isArray(j) ? j.length : 0));
      const status: Record<DocKey, boolean> = {
        CLOSED_CLIENT: !!d.closedClientsInitialized,
        HOT_LEAD: !!d.hotLeadsInitialized,
        RUNNING: !!d.runningDbInitialized,
        STAFFING_AGENCY: sCount > 0,
      };
      const following = order.find((k) => !status[k]);
      if (following) setActiveDoc(following);
    } else if (next) setActiveDoc(next);
  }

  const activeMeta = DOCS.find((d) => d.key === activeDoc)!;

  return (
    <div>
      <PageHeader
        title="Document setup"
        subtitle="Upload the four filter lists first. After that you can fetch jobs and run them through the filter."
      />

      <div className="panel">
        <h2>Operating flow</h2>
        <ol className="flow-steps">
          <li className="done">Create profile</li>
          <li className={ready ? "done" : "current"}>Setup 4 documents</li>
          <li className={ready ? "current" : ""}>Fetch jobs</li>
          <li>Filter → Review → Export</li>
        </ol>
      </div>

      <div className="panel">
        <h2>Profile</h2>
        <div className="form-grid">
          <div className="form-row">
            <label>Select existing profile</label>
            <select
              value={profileId}
              onChange={(e) => {
                setProfileId(e.target.value);
                router.replace(e.target.value ? `/setup?profileId=${e.target.value}` : "/setup");
              }}
            >
              <option value="">Select profile…</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.ready ? " ✓" : " (setup needed)"}
                </option>
              ))}
            </select>
          </div>

          <form className="create-form" onSubmit={createProfile}>
            <label htmlFor="setup-new-name">Or create a new profile</label>
            <div className="create-form-row">
              <input
                id="setup-new-name"
                type="text"
                placeholder="Profile name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={busy}
                autoComplete="off"
              />
              <button className="btn btn-primary" type="submit" disabled={busy}>
                Create profile
              </button>
            </div>
          </form>
        </div>
        {error ? <div className="error-box" style={{ marginTop: 12 }}>{error}</div> : null}
        {message ? <div className="success-box" style={{ marginTop: 12 }}>{message}</div> : null}
      </div>

      {profileId && detail ? (
        <>
          <div className="grid-stats">
            {DOCS.map((d) => (
              <button
                key={d.key}
                type="button"
                className={`stat doc-stat ${activeDoc === d.key ? "selected" : ""}`}
                onClick={() => {
                  setActiveDoc(d.key);
                  setFile(null);
                  setPreview(null);
                  setMode(d.key === "STAFFING_AGENCY" ? "REPLACE" : "REPLACE");
                }}
              >
                <div className="stat-label">{d.title}</div>
                <div className="stat-value" style={{ fontSize: "1.1rem" }}>
                  {docStatus[d.key] ? (
                    <StatusBadge status="ACTIVE" />
                  ) : (
                    <StatusBadge status="PENDING" />
                  )}
                </div>
                <div className="muted" style={{ fontSize: "0.75rem", marginTop: 6 }}>
                  {d.key === "CLOSED_CLIENT" && `${detail.counts?.closedClients ?? 0} companies`}
                  {d.key === "HOT_LEAD" && `${detail.counts?.hotLeads ?? 0} companies`}
                  {d.key === "RUNNING" && `${detail.counts?.running ?? 0} companies`}
                  {d.key === "STAFFING_AGENCY" && `${staffingCount} agencies`}
                </div>
              </button>
            ))}
          </div>

          <div className="panel">
            <h2>{activeMeta.title}</h2>
            <p className="muted">{activeMeta.blurb}</p>

            <div className="form-grid" style={{ marginTop: 12 }}>
              <div className="form-row">
                <label>Import mode</label>
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="REPLACE">Replace current list</option>
                  <option value="ADD">Add new records</option>
                  <option value="UPDATE">Update matching records</option>
                </select>
              </div>
              <div className="form-row">
                <label>CSV file (Date, Company Name, Job Title, Job Link, Checkbox, Extra)</label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setPreview(null);
                  }}
                />
              </div>
              <div className="row">
                <button className="btn" type="button" onClick={previewFile} disabled={!file || busy}>
                  Preview
                </button>
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={confirmUpload}
                  disabled={!file || busy}
                >
                  Upload into filter lists
                </button>
                {activeMeta.profileScoped ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      markEmpty(activeDoc as "CLOSED_CLIENT" | "HOT_LEAD" | "RUNNING")
                    }
                  >
                    Mark intentionally empty
                  </button>
                ) : null}
              </div>
            </div>

            {preview ? (
              <div style={{ marginTop: 16 }}>
                <p className="muted">
                  {preview.validRows} valid / {preview.totalRows} total · {preview.errors?.length || 0} errors
                </p>
                {preview.errors?.length ? (
                  <div className="error-box" style={{ marginTop: 8 }}>
                    First errors:{" "}
                    {preview.errors
                      .slice(0, 3)
                      .map((e: any) => `row ${e.rowNumber}: ${e.reason}`)
                      .join(" · ")}
                  </div>
                ) : (
                  <div className="success-box" style={{ marginTop: 8 }}>
                    Mapping looks good. Confirm upload to save into the filter lists.
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <div className="panel">
            <h2>Next step</h2>
            {ready ? (
              <>
                <div className="success-box" style={{ marginBottom: 12 }}>
                  Documents are ready for {detail.name}. Fetch jobs next — filtering runs after the fetch.
                </div>
                <div className="row">
                  <Link className="btn btn-primary" href={`/fetch?profileId=${profileId}`}>
                    Go to fetch planner
                  </Link>
                  <Link className="btn" href={`/import?profileId=${profileId}&listType=FRESH`}>
                    Or upload fresh-leads CSV
                  </Link>
                </div>
              </>
            ) : (
              <div className="error-box">
                Still needed:{" "}
                {(detail.readiness?.missing || []).join("; ") ||
                  Object.entries(docStatus)
                    .filter(([, ok]) => !ok)
                    .map(([k]) => k.replace(/_/g, " ").toLowerCase())
                    .join(", ")}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="panel">
          <div className="empty">Create or select a profile to upload the four documents.</div>
        </div>
      )}
    </div>
  );
}
