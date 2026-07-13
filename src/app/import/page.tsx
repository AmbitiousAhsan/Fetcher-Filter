import { Suspense } from "react";
import ImportPage from "./ImportClient";

export default function Page() {
  return (
    <Suspense fallback={<div className="muted">Loading import…</div>}>
      <ImportPage />
    </Suspense>
  );
}
