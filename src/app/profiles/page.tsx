"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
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
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch("/api/profiles");
    setProfiles(await res.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function createProfile() {
    if (!name.trim()) return;
    setBusy(true);
    await fetch("/api/profiles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, copyDefaultTitles: true }),
    });
    setName("");
    setBusy(false);
    await load();
  }

  return (
    <div>
      <PageHeader
        title="Profiles"
        subtitle="Each profile has its own closed clients, hot leads, running database, and job titles."
      />

      <div className="panel">
        <h2>Create profile</h2>
        <div className="row">
          <input
            placeholder="Profile name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ maxWidth: 320 }}
          />
          <button className="btn btn-primary" onClick={createProfile} disabled={busy}>
            Create
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>Active profiles</h2>
        {profiles.length === 0 ? (
          <div className="empty">No profiles yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Titles</th>
                  <th>Setup</th>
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
                          Incomplete
                        </span>
                      )}
                    </td>
                    <td>
                      <Link href={`/profiles/${p.id}`} style={{ color: "var(--accent)" }}>
                        Open
                      </Link>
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
