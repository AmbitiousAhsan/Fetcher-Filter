import { Suspense } from "react";
import FetchClient from "./FetchClient";

export default function Page() {
  return (
    <Suspense fallback={<div className="muted">Loading fetch planner…</div>}>
      <FetchClient />
    </Suspense>
  );
}
