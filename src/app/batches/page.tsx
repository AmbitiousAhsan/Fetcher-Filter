"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader, StatusBadge } from "@/components/ui";

export default function BatchesPage() {
  const [batches, setBatches] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/batches")
      .then((r) => r.json())
      .then(setBatches);
  }, []);

  return (
    <div>
      <PageHeader title="Batches" subtitle="Fresh uploads and fetch results ready for review." />
      <div className="panel">
        {batches.length === 0 ? (
          <div className="empty">No batches yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Profile</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>File</th>
                  <th>Records</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>{b.profile?.name || "—"}</td>
                    <td>{b.type}</td>
                    <td><StatusBadge status={b.status} /></td>
                    <td className="muted">{b.sourceFilename || "—"}</td>
                    <td>{b._count?.records ?? "—"}</td>
                    <td className="muted">{new Date(b.createdAt).toLocaleString()}</td>
                    <td>
                      <Link href={`/batches/${b.id}`} style={{ color: "var(--accent)" }}>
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
