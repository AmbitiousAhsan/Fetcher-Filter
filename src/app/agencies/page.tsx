"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui";

export default function AgenciesPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [aliasCompanyId, setAliasCompanyId] = useState("");
  const [alias, setAlias] = useState("");

  async function load(query = q) {
    const res = await fetch(`/api/lists?type=STAFFING_AGENCY&q=${encodeURIComponent(query)}`);
    setRows(await res.json());
  }

  useEffect(() => {
    load();
  }, []);

  async function addAgency() {
    if (!name.trim()) return;
    await fetch("/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_company",
        type: "STAFFING_AGENCY",
        companyName: name,
      }),
    });
    setName("");
    await load();
  }

  async function addAlias() {
    if (!aliasCompanyId || !alias.trim()) return;
    await fetch("/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "add_alias",
        companyId: aliasCompanyId,
        alias,
      }),
    });
    setAlias("");
    await load();
  }

  async function markFalsePositive(companyId: string) {
    await fetch("/api/lists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "false_positive",
        type: "STAFFING_AGENCY",
        companyId,
      }),
    });
    await load();
  }

  return (
    <div>
      <PageHeader
        title="Global agency list"
        subtitle="Staffing and recruitment agencies are blocked for every profile."
        actions={
          <Link className="btn btn-primary" href="/import?listType=STAFFING_AGENCY">
            Upload CSV
          </Link>
        }
      />

      <div className="panel">
        <h2>Add agency</h2>
        <div className="row">
          <input
            placeholder="Company name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ maxWidth: 360 }}
          />
          <button className="btn btn-primary" onClick={addAgency}>Add</button>
        </div>
      </div>

      <div className="panel">
        <h2>Add alias</h2>
        <div className="row">
          <select
            value={aliasCompanyId}
            onChange={(e) => setAliasCompanyId(e.target.value)}
            style={{ maxWidth: 280 }}
          >
            <option value="">Select company</option>
            {rows.map((r) => (
              <option key={r.companyId} value={r.companyId}>
                {r.company.canonicalName}
              </option>
            ))}
          </select>
          <input
            placeholder="Alias name"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            style={{ maxWidth: 280 }}
          />
          <button className="btn" onClick={addAlias}>Save alias</button>
        </div>
      </div>

      <div className="panel">
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Agencies ({rows.length})</h2>
          <input
            placeholder="Search…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load()}
            style={{ maxWidth: 240 }}
          />
        </div>
        {rows.length === 0 ? (
          <div className="empty">No staffing agencies loaded.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Normalized</th>
                  <th>Aliases</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td style={{ color: "var(--red)", fontWeight: 600 }}>
                      {r.company.canonicalName}
                    </td>
                    <td className="mono muted">{r.company.normalizedName}</td>
                    <td className="muted">
                      {(r.company.aliases || []).map((a: any) => a.alias).join(", ") || "—"}
                    </td>
                    <td>
                      <button className="btn" onClick={() => markFalsePositive(r.companyId)}>
                        Mark false positive
                      </button>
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
