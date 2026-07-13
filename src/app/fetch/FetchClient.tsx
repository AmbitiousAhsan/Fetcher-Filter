"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PageHeader, StatusBadge } from "@/components/ui";
import { US_STATES, JOB_SOURCES } from "@/lib/constants";

export default function FetchClient() {
  const search = useSearchParams();
  const router = useRouter();
  const [profiles, setProfiles] = useState<any[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>(["TX", "FL", "CA"]);
  const [titles, setTitles] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>(["INDEED"]);
  const [postingAgeDays, setPostingAgeDays] = useState(3);
  const [maxResults, setMaxResults] = useState(50);
  const [plan, setPlan] = useState<any>(null);
  const [progress, setProgress] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [filterResults, setFilterResults] = useState<any[] | null>(null);

  useEffect(() => {
    fetch("/api/profiles")
      .then((r) => r.json())
      .then(async (ps) => {
        setProfiles(ps);
        if (ps[0]) {
          setSelectedProfiles([ps[0].id]);
          const detail = await fetch(`/api/profiles/${ps[0].id}`).then((r) => r.json());
          setTitles((detail.jobTitles || []).filter((t: any) => t.active).slice(0, 5).map((t: any) => t.title));
        }
      });

    const planId = search.get("planId");
    if (planId) {
      fetch(`/api/fetch?planId=${planId}`)
        .then((r) => r.json())
        .then((p) => {
          setProgress(p);
          setPlan({ plan: { id: planId } });
        });
    }
  }, [search]);

  async function loadTitlesForProfiles(ids: string[]) {
    const all = new Set<string>();
    for (const id of ids) {
      const detail = await fetch(`/api/profiles/${id}`).then((r) => r.json());
      for (const t of detail.jobTitles || []) {
        if (t.active) all.add(t.title);
      }
    }
    setTitles([...all].slice(0, 8));
  }

  function toggle(list: string[], value: string, setter: (v: string[]) => void) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  const combinations = useMemo(
    () => sources.length * states.length * titles.length,
    [sources, states, titles]
  );

  async function createPlan() {
    setBusy(true);
    setMessage("");
    setFilterResults(null);
    const res = await fetch("/api/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        profileIds: selectedProfiles,
        states,
        titles,
        sources,
        postingAgeDays,
        maxResults,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (json.error) {
      setMessage(json.error);
      return;
    }
    setPlan(json);
    setProgress(null);
  }

  async function startFetch() {
    if (!plan?.plan?.id) return;
    setBusy(true);
    const res = await fetch("/api/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", planId: plan.plan.id }),
    });
    const json = await res.json();
    setProgress(json);
    setBusy(false);
  }

  async function retryFailed() {
    if (!plan?.plan?.id) return;
    setBusy(true);
    const res = await fetch("/api/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retry", planId: plan.plan.id }),
    });
    setProgress(await res.json());
    setBusy(false);
  }

  async function sendToFilter() {
    if (!plan?.plan?.id) return;
    setBusy(true);
    const res = await fetch("/api/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send_to_filter",
        planId: plan.plan.id,
        profileIds: selectedProfiles,
      }),
    });
    const json = await res.json();
    setBusy(false);
    if (json.error) {
      setMessage(json.error);
      return;
    }
    setFilterResults(json);
    if (json[0]?.batchId) {
      router.push(`/batches/${json[0].batchId}`);
    }
  }

  return (
    <div>
      <PageHeader
        title="Fetch planner"
        subtitle="Select profiles, states, titles, and sources. Review the plan, then start."
      />

      {message ? <div className="error-box" style={{ marginBottom: 16 }}>{message}</div> : null}

      <div className="panel">
        <h2>1. Profiles</h2>
        <div className="chip-grid">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              className={selectedProfiles.includes(p.id) ? "chip selected" : "chip"}
              onClick={() => {
                const next = selectedProfiles.includes(p.id)
                  ? selectedProfiles.filter((x) => x !== p.id)
                  : [...selectedProfiles, p.id];
                setSelectedProfiles(next);
                loadTitlesForProfiles(next);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>2. States</h2>
        <div className="chip-grid" style={{ maxHeight: 180, overflow: "auto" }}>
          {US_STATES.map((s) => (
            <button
              key={s.code}
              type="button"
              className={states.includes(s.code) ? "chip selected" : "chip"}
              onClick={() => toggle(states, s.code, setStates)}
            >
              {s.code}
            </button>
          ))}
        </div>
      </div>

      <div className="panel">
        <h2>3. Job titles</h2>
        <div className="chip-grid">
          {titles.map((t) => (
            <button
              key={t}
              type="button"
              className="chip selected"
              onClick={() => toggle(titles, t, setTitles)}
            >
              {t}
            </button>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 8, fontSize: "0.8rem" }}>
          Titles load from selected profiles. Click to deselect.
        </p>
      </div>

      <div className="panel">
        <h2>4. Sources</h2>
        <div className="chip-grid">
          {JOB_SOURCES.map((s) => (
            <button
              key={s}
              type="button"
              className={sources.includes(s) ? "chip selected" : "chip"}
              onClick={() => toggle(sources, s, setSources)}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <div className="form-row" style={{ maxWidth: 160 }}>
            <label>Posting age (days)</label>
            <input
              type="number"
              min={1}
              max={3}
              value={postingAgeDays}
              onChange={(e) => setPostingAgeDays(parseInt(e.target.value || "3", 10))}
            />
          </div>
          <div className="form-row" style={{ maxWidth: 160 }}>
            <label>Max results / search</label>
            <input
              type="number"
              min={1}
              max={200}
              value={maxResults}
              onChange={(e) => setMaxResults(parseInt(e.target.value || "50", 10))}
            />
          </div>
        </div>
      </div>

      <div className="panel">
        <h2>5. Plan summary</h2>
        <div className="grid-stats">
          <div className="stat">
            <div className="stat-label">Combinations</div>
            <div className="stat-value">{combinations}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Est. requests</div>
            <div className="stat-value">{combinations}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Profiles</div>
            <div className="stat-value">{selectedProfiles.length}</div>
          </div>
        </div>
        <div className="row">
          <button
            className="btn btn-primary"
            onClick={createPlan}
            disabled={busy || !selectedProfiles.length || !states.length || !titles.length || !sources.length}
          >
            Create fetch plan
          </button>
          {plan?.plan?.id ? (
            <button className="btn btn-success" onClick={startFetch} disabled={busy}>
              Start fetch
            </button>
          ) : null}
        </div>
        {plan?.summary ? (
          <pre className="mono muted" style={{ marginTop: 12, whiteSpace: "pre-wrap" }}>
            {JSON.stringify(plan.summary, null, 2)}
          </pre>
        ) : null}
      </div>

      {progress ? (
        <div className="panel">
          <h2>Fetch progress</h2>
          <div className="row" style={{ marginBottom: 12 }}>
            <StatusBadge status={progress.status} />
            <span className="muted">
              {progress.completedSearches}/{progress.plannedSearches} searches ·{" "}
              {progress.rawResultsFound} raw · {progress.jobPagesValidated} validated
            </span>
          </div>
          {progress.currentSource ? (
            <p className="muted">
              Current: {progress.currentSource} / {progress.currentState} / {progress.currentJobTitle}
            </p>
          ) : null}
          <div className="table-wrap" style={{ marginBottom: 12 }}>
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>State</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Raw</th>
                  <th>Valid</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {(progress.tasks || []).map((t: any) => (
                  <tr key={t.id}>
                    <td>{t.source}</td>
                    <td>{t.state}</td>
                    <td>{t.jobTitle}</td>
                    <td><StatusBadge status={t.status} /></td>
                    <td>{t.rawCount}</td>
                    <td>{t.validatedCount}</td>
                    <td className="muted">{t.errorMessage || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row">
            {progress.failedSearches > 0 ? (
              <button className="btn" onClick={retryFailed} disabled={busy}>
                Retry failed tasks
              </button>
            ) : null}
            <button className="btn btn-primary" onClick={sendToFilter} disabled={busy}>
              Send to filter
            </button>
          </div>
        </div>
      ) : null}

      {filterResults ? (
        <div className="panel">
          <div className="success-box">Fetched jobs sent through the shared filtering engine.</div>
          <pre className="mono muted" style={{ marginTop: 12 }}>
            {JSON.stringify(filterResults, null, 2)}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
