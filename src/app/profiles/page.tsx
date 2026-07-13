"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader, StatusBadge } from "@/components/ui";

type Profile = {
  id: string;
  name: string;
  status: string;
  ready: boolean;
  missing: string[];
  titleCount: number;
  closedClientsInitialized: boolean;
  hotLeadsInitialized: boolean;
  runningDbInitialized: boolean;
};

export default function ProfilesPage() {
  const router = useRouter();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    const res = await fetch("/api/profiles");
    const json = await res.json();
    if (Array.isArray(json)) setProfiles(json);
    else setError(json.error || "Failed to load profiles");
  }

  useEffect(() => {
    load();
  }, []);

  async function createProfile(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a profile name first.");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, copyDefaultTitles: true }),
      });
      const json = await res.json();
      if (!res.ok || json.error) {
        setError(json.error || "Could not create profile");
        setBusy(false);
        return;
      }
      setName("");
      setSuccess(`Created “${json.name}”. Continue to document setup.`);
      await load();
      setBusy(false);
      router.push(`/setup?profileId=${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Profiles"
        subtitle="Create a profile, then upload its four filter documents before fetching or filtering."
        actions={
          <Link className="btn btn-primary" href="/setup">
            Setup documents
          </Link>
        }
      />

      <div className="panel">
        <h2>Create profile</h2>
        <form className="create-form" onSubmit={createProfile}>
          <label htmlFor="profile-name">Profile name</label>
          <div className="create-form-row">
            <input
              id="profile-name"
              type="text"
              name="profileName"
              autoComplete="off"
              placeholder="e.g. Malik Waqas"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={busy}
            />
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create & setup"}
            </button>
          </div>
        </form>
        {error ? <div className="error-box" style={{ marginTop: 12 }}>{error}</div> : null}
        {success ? <div className="success-box" style={{ marginTop: 12 }}>{success}</div> : null}
      </div>

      <div className="panel">
        <h2>Active profiles</h2>
        {profiles.length === 0 ? (
          <div className="empty">No profiles yet. Create one above.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Titles</th>
                  <th>Documents</th>
                  <th>Ready</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                    </td>
                    <td>{p.titleCount}</td>
                    <td className="muted" style={{ fontSize: "0.8rem" }}>
                      Closed: {p.closedClientsInitialized ? "✓" : "—"} · Hot:{" "}
                      {p.hotLeadsInitialized ? "✓" : "—"} · Running:{" "}
                      {p.runningDbInitialized ? "✓" : "—"}
                    </td>
                    <td>
                      {p.ready ? (
                        <StatusBadge status="ACTIVE" />
                      ) : (
                        <span className="muted" title={p.missing.join(", ")}>
                          Setup needed
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="row">
                        <Link href={`/setup?profileId=${p.id}`} style={{ color: "var(--accent)" }}>
                          Setup docs
                        </Link>
                        <Link href={`/profiles/${p.id}`} style={{ color: "var(--accent)" }}>
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
