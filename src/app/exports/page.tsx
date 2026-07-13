"use client";

import { useEffect, useState } from "react";
import { PageHeader, StatusBadge } from "@/components/ui";

export default function ExportsPage() {
  const [exports, setExports] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/exports")
      .then((r) => r.json())
      .then(setExports);
  }, []);

  return (
    <div>
      <PageHeader
        title="Exports"
        subtitle="Re-download clean, rejected, and audit CSVs from approved work."
      />
      <div className="panel">
        {exports.length === 0 ? (
          <div className="empty">No exports yet. Export from a batch review page.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Type</th>
                  <th>Rows</th>
                  <th>Batch</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {exports.map((e) => (
                  <tr key={e.id}>
                    <td>{e.filename}</td>
                    <td><StatusBadge status={e.exportType} /></td>
                    <td>{e.rowCount}</td>
                    <td className="mono muted">{e.batchId.slice(0, 8)}…</td>
                    <td className="muted">{new Date(e.createdAt).toLocaleString()}</td>
                    <td>
                      <a href={`/api/exports?id=${e.id}`} style={{ color: "var(--accent)" }}>
                        Download
                      </a>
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
