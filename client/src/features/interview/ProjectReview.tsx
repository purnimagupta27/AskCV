import { ProjectStory } from "./ProjectStory";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useAppSelector } from "../../utils/auth-store";
import { getRun, confirmProjects, generateProject, type Project, type Run } from "./projectApi";

function EditProjects({
  run,
  busy,
  submit,
}: {
  run: Run;
  busy: boolean;
  submit: (items: Project[]) => void;
}) {
  const [items, setItems] = useState(run.projects);
  const [consent, setConsent] = useState(false);
  const needsCode = items.some((p) => p.mode === "code");
  function change(id: string, values: Partial<Project>) {
    const reset = values.name !== undefined || values.sources !== undefined;
    setItems(
      items.map((p) =>
        p.id === id ? { ...p, ...values, ...(reset ? { keepEvidence: false } : {}) } : p,
      ),
    );
    if (values.sources || values.mode) setConsent(false);
  }
  const valid =
    items.length > 0 &&
    items.every(
      (p) =>
        p.name.trim() &&
        (p.mode === "resume-only" ||
          (p.sources.length > 0 && p.sources.every((s) => s.repo.trim()))),
    );
  return (
    <fieldset disabled={busy} className="cv-edit">
      <legend>Check the projects and tell us which parts you built.</legend>
      {run.warnings.map((w) => (
        <p key={w}>{w}</p>
      ))}
      {items.map((p, i) => (
        <section key={p.id} className="cv-card">
          <div className="cv-row">
            <h2>Project {i + 1}</h2>
            <button onClick={() => setItems(items.filter((x) => x.id !== p.id))}>
              Remove project
            </button>
          </div>
          <label>
            Project name
            <input
              maxLength={150}
              value={p.name}
              onChange={(e) => change(p.id, { name: e.target.value })}
            />
          </label>
          {!!p.excerpts?.length && (
            <details>
              <summary>
                {p.keepEvidence === false ? "Original evidence excluded" : "Review resume evidence"}
              </summary>
              {p.excerpts.map((e, n) => (
                <p key={n}>{e}</p>
              ))}
              {p.keepEvidence === false ? (
                <p>Use the contribution field to add corrected context for this project.</p>
              ) : (
                <button onClick={() => change(p.id, { keepEvidence: false })}>
                  Exclude this evidence
                </button>
              )}
            </details>
          )}
          <label>
            Your contribution (optional)
            <textarea
              maxLength={3000}
              value={p.contribution}
              onChange={(e) => change(p.id, { contribution: e.target.value })}
            />
          </label>
          <label>
            Review method
            <select
              value={p.mode}
              onChange={(e) =>
                change(
                  p.id,
                  e.target.value === "code"
                    ? {
                        mode: "code",
                        sources: p.sources.length ? p.sources : [{ repo: "", folder: "" }],
                      }
                    : { mode: "resume-only" },
                )
              }
            >
              <option value="resume-only">Resume only ? no code review</option>
              <option value="code">Public GitHub code</option>
            </select>
          </label>
          {p.mode === "code" && (
            <>
              {p.sources.map((s, j) => (
                <div key={j} className="cv-source">
                  <label>
                    GitHub URL or owner/repo
                    <input
                      placeholder="owner/repository"
                      value={s.repo}
                      onChange={(e) =>
                        change(p.id, {
                          sources: p.sources.map((v, n) =>
                            n === j ? { ...v, repo: e.target.value } : v,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    Folder (optional)
                    <input
                      placeholder="client/src"
                      value={s.folder}
                      onChange={(e) =>
                        change(p.id, {
                          sources: p.sources.map((v, n) =>
                            n === j ? { ...v, folder: e.target.value } : v,
                          ),
                        })
                      }
                    />
                  </label>
                  <button
                    onClick={() => change(p.id, { sources: p.sources.filter((_, n) => n !== j) })}
                  >
                    Remove source
                  </button>
                </div>
              ))}
              <button
                disabled={p.sources.length >= 8}
                onClick={() => change(p.id, { sources: [...p.sources, { repo: "", folder: "" }] })}
              >
                + Add repository
              </button>
            </>
          )}
        </section>
      ))}
      <button
        disabled={items.length >= 30}
        onClick={() =>
          setItems([
            ...items,
            {
              id: crypto.randomUUID(),
              name: "",
              contribution: "",
              sources: [],
              resumeRefs: [],
              mode: "resume-only",
              consent: false,
              status: "pending",
            },
          ])
        }
      >
        + Add project
      </button>
      {needsCode && (
        <label className="cv-consent">
          <input
            type="checkbox"
            aria-label="Allow public code review"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          I authorize AskCV to read these public repositories and send selected code excerpts to
          Groq for analysis. Only include code you can share. Code is never run.
        </label>
      )}
      <p className="cv-muted">
        Unfinished reports expire after 24 hours. You can return using this page's URL.
      </p>
      <button
        className="cv-button"
        disabled={!valid || (needsCode && !consent)}
        onClick={() =>
          submit(
            items.map((p) => ({
              ...p,
              consent: p.mode === "code" && consent,
              sources: p.sources.map((s) => ({
                repo: s.repo
                  .trim()
                  .replace(/^https:\/\/github\.com\//i, "")
                  .replace(/\/$/, "")
                  .replace(/\.git$/, ""),
                folder: s.folder.trim(),
              })),
            })),
          )
        }
      >
        Generate reports
      </button>
    </fieldset>
  );
}

export function ProjectReview() {
  const { runId = "" } = useParams();
  const user = useAppSelector((s) => s.auth.user);
  return <RunScreen key={user?.id + runId} id={runId} />;
}

function RunScreen({ id }: { id: string }) {
  const [run, setRun] = useState<Run>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const running = run?.projects.some((p) => p.status === "running");
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (busy || (run && !running)) return;
    let ignore = false;
    const timer = setTimeout(
      () => {
        getRun(id)
          .then((r) => {
            if (!ignore) setRun(r);
          })
          .catch((e) => {
            if (!ignore) setError(e.message);
          });
      },
      run ? 3000 : 0,
    );
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [id, busy, run, running]);

  async function processProjects(draft?: Project[], retry?: string, resumeOnly = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const current = draft ? await confirmProjects(id, draft) : run;
      if (!current || !active.current) return;
      setRun(current);
      for (const item of current.projects) {
        if (retry ? item.id !== retry : item.status !== "pending") continue;
        if (!active.current) return;
        setRun(
          (prev) =>
            prev && {
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === item.id ? { ...p, status: "running" } : p,
              ),
            },
        );
        try {
          await generateProject(id, item.id, resumeOnly);
        } catch (e) {
          if (active.current) setError(e instanceof Error ? e.message : "Please retry.");
        }
        const updated = await getRun(id);
        if (!active.current) return;
        setRun(updated);
      }
    } catch (e) {
      if (active.current)
        setError(e instanceof Error ? e.message : "Connection failed. Reload to resume.");
    } finally {
      if (active.current) setBusy(false);
    }
  }
  const [selected, choose] = useState("");
  const ready = run?.projects.filter((p) => p.report) ?? [];
  const current = ready.find((p) => p.id === selected) ?? ready[0];
  const count = run?.projects.filter((p) => p.status === "complete").length;
  return (
    <main className="cv-shell cv-run">
      <div className="cv-row">
        <h1>{run?.confirmed ? "Project reports" : "Review your projects"}</h1>
        <Link to="/interview">New report</Link>
      </div>
      {error && (
        <p role="alert" className="auth-error">
          {error}
        </p>
      )}
      {!run && !error && <p role="status">Loading your projects.</p>}
      {run && !run.confirmed && (
        <EditProjects run={run} busy={busy} submit={(items) => void processProjects(items)} />
      )}
      {run?.confirmed && (
        <>
          <p role="status">
            {count} of {run.projects.length} reports ready
          </p>
          <p>
            Resume match estimate <strong>{run.matchScore} / 100</strong>
          </p>
          {!busy && run.projects.some((p) => p.status === "pending") && (
            <button className="cv-button" onClick={() => void processProjects()}>
              Resume
            </button>
          )}
          {run.projects.map((p) => (
            <div key={p.id} className="cv-row cv-status">
              <b>{p.name}</b>
              <span>{p.status === "running" ? "Reviewing." : p.status}</span>
              {p.status === "failed" && (
                <>
                  <span>{p.error}</span>
                  <button disabled={busy} onClick={() => void processProjects(undefined, p.id)}>
                    Retry {p.name}
                  </button>
                  {p.mode === "code" && (
                    <button
                      disabled={busy}
                      onClick={() => void processProjects(undefined, p.id, true)}
                    >
                      Use resume only
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
          {current?.report && (
            <>
              <nav className="cv-pills" aria-label="Completed reports">
                {ready.map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={item.id === current.id}
                    onClick={() => choose(item.id)}
                  >
                    {item.name}
                  </button>
                ))}
              </nav>
              <ProjectStory
                key={current.id}
                report={current.report}
                requirements={run.requirements}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
