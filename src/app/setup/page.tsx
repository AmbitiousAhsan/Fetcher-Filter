import { Suspense } from "react";
import SetupClient from "./SetupClient";

export default function Page() {
  return (
    <Suspense fallback={<div className="muted">Loading setup…</div>}>
      <SetupClient />
    </Suspense>
  );
}
