import { Menu } from "@base-ui/react/menu";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import { SignOutButton } from "../auth/components/SignOutButton";
import "./interview.css";

type CodeSource = { repository: string; commit: string; path: string; startLine: number; endLine: number };
type Question = { question: string; intention: string; answer: string; codeSource?: CodeSource };
type SkillAnalysis = "partial" | "complete" | "unavailable" | "unspecified";
const gapStatus = {
  unverified: "No supporting example",
  listed: "Listed without an example",
  related: "Related experience only",
  applied: "More depth required",
  advanced: "Advanced experience",
};
type SkillGap = {
  level: keyof typeof gapStatus;
  skill: string;
  severity: "low" | "medium" | "high";
  priority: "required" | "role" | "preferred";
  reason: string;
  jobQuote: string;
  context: string;
  source: "resume" | "self" | "none";
  evidence: string;
  action: string;
};
type Practice = {
  technicalQuestions: Question[];
  behavioralQuestions: Question[];
  skillGaps: SkillGap[];
  preparationPlan: { day: number; focus: string; tasks: string[] }[];
};

type Project = { name: string; skillGaps: SkillGap[] };
type Report = Practice & {
  skillAnalysis: SkillAnalysis;
  id: string;
  matchScore: number;
  projects: Project[];
  codeAnalysis?: {
    repositories: { repository: string; status: "indexed" | "cached" | "unavailable" }[];
    retrievedChunks: number;
    usedChunks: number;
  };
};

export function InterviewLayout() {
  const { user, status } = useAppSelector((state) => state.auth);
  const { refetch } = authClient.useSession();

  if (status === "loading") return <main className="cv-shell" role="status">Checking your session.</main>;
  if (status === "error") return (
    <main className="cv-shell">
      <p role="alert">We couldn't check your session.</p>
      <button className="cv-button" onClick={() => void refetch()}>Retry connection</button>
    </main>
  );
  if (!user) return <Navigate to="/" replace />;

  return (
    <>
      <header className="cv-nav">
        <Link className="brand" to="/interview">AskCV<span className="heading-dot">.</span></Link>
        <SignOutButton className="cv-signout" />
      </header>
      <Outlet />
    </>
  );
}

export function InterviewInput() {
  const navigate = useNavigate();
  const { user } = useAppSelector((state) => state.auth);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const [resume, setResume] = useState<File>();
  const [job, setJob] = useState("");
  const [about, setAbout] = useState("");
  const [repositoryLinks, setRepositoryLinks] = useState("");
  const [editingJob, setEditingJob] = useState(true);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [retryable, setRetryable] = useState(false);
  const [error, setError] = useState("");

  function editDescription(isJob: boolean) {
    setEditingJob(isJob);
    setError("");
    requestAnimationFrame(() => editor.current?.focus());
  }

  function chooseResume(file?: File) {
    if (!file) return;
    if (!file.size || !/\.pdf$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      setError("Choose a non-empty PDF up to 5 MB.");
      return;
    }
    setResume(file);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setRetryable(false);
    if (!resume || !job.trim()) {
      const missing = [
        !resume && "Resume: Upload your resume as a PDF using +.",
        !job.trim() && "Job description: Add the role you're preparing for.",
      ].filter(Boolean);
      if (!job.trim()) editDescription(true);
      setError(`We couldn't process your request. Please add:\n${missing.join("\n")}`);
      return;
    }
    const data = new FormData();
    data.set("resume", resume);
    data.set("jobDescription", job.trim());
    data.set("selfDescription", about.trim());
    if (repositoryLinks.trim()) data.set("repositoryLinks", repositoryLinks.trim());
    setError("");
    setBusy(true);
    const timer = window.setTimeout(() => setSlow(true), 15000);
    try {
      const response = await fetch(`${API_URL}/api/interview/generate`, {
        method: "POST",
        credentials: "include",
        body: data,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setRetryable(response.status === 429 || response.status >= 500);
        const fieldErrors = body?.errors as Record<string, unknown> | undefined;
        const details = fieldErrors && Object.entries(fieldErrors)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string")
          .map(([field, message]) => `${field === "jobDescription" ? "Job description" : field === "selfDescription" ? "Self-description" : "Resume"}: ${message}`);
        setError(details?.length
          ? `${body?.message || "We couldn't process your request."}\n${details.join("\n")}`
          : body?.message || "We couldn't generate your report. Please try again.");
        return;
      }
      const report: Report = await response.json();
      navigate("/interview/result", { state: { report, owner: user?.id } });
    } catch {
      setRetryable(true);
      setError("We couldn't connect to AskCV. Check your connection and try again.");
    } finally {
      window.clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  }

  return (
    <main className="cv-shell cv-input">
      <section className="cv-intro">
        <h1>Prepare for your <em>next interview.</em></h1>
        <p>Add your resume and job description. Get one set of interview questions and skill gaps by project. A self-description is optional.</p>
      </section>
      <form onSubmit={submit} aria-busy={busy}>
        <div className="cv-composer">
          <input hidden ref={picker} type="file" accept=".pdf,application/pdf"
            onChange={(event) => {
              chooseResume(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="cv-attachments">
            {resume && (
              <div className="cv-file">
                <button type="button" disabled={busy} title="Replace resume" onClick={() => picker.current?.click()}>
                  {resume.name}
                </button>
                <button type="button" disabled={busy} aria-label="Remove resume" onClick={() => setResume(undefined)}>×</button>
              </div>
            )}
            {(about || !editingJob) && (
              <>
                <button type="button" disabled={busy} aria-pressed={editingJob} onClick={() => editDescription(true)}>
                  Job description {job.trim() && "✓"}
                </button>
                <button type="button" disabled={busy} aria-pressed={!editingJob} onClick={() => editDescription(false)}>
                  Self-description {about.trim() && "✓"}
                </button>
              </>
            )}
          </div>
          <div className="cv-message">
            <Menu.Root>
              <Menu.Trigger type="button" className="cv-add" disabled={busy} aria-label="Add interview details">+</Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="start" sideOffset={10}>
                  <Menu.Popup className="cv-menu" finalFocus={false}>
                    <Menu.Item onClick={() => picker.current?.click()}>
                      Resume <small>PDF · up to 5 MB</small>
                    </Menu.Item>
                    <Menu.Item onClick={() => editDescription(false)}>Self-description <small>Optional</small></Menu.Item>
                    <Menu.Item onClick={() => editDescription(true)}>Job description</Menu.Item>
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
            <textarea
              key={String(editingJob)}
              ref={editor}
              disabled={busy}
              rows={1}
              aria-label={editingJob ? "Job description" : "Self-description"}
              placeholder={editingJob ? "Paste the job description." : "Tell us about yourself."}
              value={editingJob ? job : about}
              onChange={(event) => {
                if (editingJob) setJob(event.target.value);
                else setAbout(event.target.value);
                setError("");
              }}
            />
            <button type="submit" className="cv-send" disabled={busy} aria-label="Generate interview report" title="Generate interview report">
              {busy ? <span className="spinner" /> : "↑"}
            </button>
          </div>
        </div>
        <label className="cv-repo-input">
          <span>GitHub repositories (optional)</span>
          <input type="text" disabled={busy} value={repositoryLinks} maxLength={2000}
            onChange={event => setRepositoryLinks(event.target.value)}
            placeholder="https://github.com/owner/project" />
          <small>Links in your PDF are detected automatically. You can also add up to 3 public repository links separated by spaces.</small>
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {error && retryable && resume && job.trim() && !busy && (
          <div>
            <p className="cv-muted">Your PDF and job description are still here. You can retry without uploading again.</p>
            <button className="cv-button" type="submit">Retry report</button>
          </div>
        )}
        {busy && <p className="cv-muted" role="status">
          {slow ? "Still working on your report. Keep this page open while you wait."
            : "Preparing your questions and checking skill gaps..."}
        </p>}
      </form>
    </main>
  );
}

function SourceLink({ source }: { source: CodeSource }) {
  if (!/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(source.repository) || !/^[a-f0-9]{40}$/.test(source.commit)) return null;
  const path = source.path.split("/").map(encodeURIComponent).join("/");
  const href = `https://github.com/${source.repository}/blob/${source.commit}/${path}#L${source.startLine}-L${source.endLine}`;
  return <p><strong>GitHub code reference</strong>
    <a className="cv-source-link" href={href} target="_blank" rel="noopener noreferrer">
      {source.repository}/{source.path}:{source.startLine}
    </a>
  </p>;
}

function Questions({ title, items }: { title: string; items: Question[] }) {
  return (
    <section className="cv-card">
      <h2>{title}</h2>
      {items.length === 0 && <p className="cv-muted">No questions were generated.</p>}
      {items.map((item, index) => (
        <details key={index}>
          <summary>{item.question}</summary>
          <p><strong>What it tests</strong> {item.intention}</p>
          <p><strong>Suggested answer</strong> {item.answer}</p>
          {item.codeSource && <SourceLink source={item.codeSource} />}
        </details>
      ))}
    </section>
  );
}

export function InterviewResult() {
  const { user } = useAppSelector((state) => state.auth);
  const state = useLocation().state as { report?: Report; owner?: string } | null;
  const report = state?.owner === user?.id ? state?.report : undefined;

  if (!report) return (
    <main className="cv-shell">
      <h1>No report to display</h1>
      <p className="cv-muted">Submit your resume and job description to generate a report.</p>
      <Link className="cv-button" to="/interview">Start interview prep</Link>
    </main>
  );

  return (
    <main className="cv-shell cv-results">
      <header className="cv-result-heading">
        <h1>Your interview <em>report.</em></h1>
        <Link className="cv-button" to="/interview">New report</Link>
      </header>
      <section className="cv-card cv-score">
        <h2>Resume match</h2>
        <p><strong>{report.matchScore}</strong> / 100</p>
        <meter aria-label="Resume match score" min={0} max={100} value={report.matchScore} />
      </section>
      {report.codeAnalysis && (
        <section className="cv-card cv-code-analysis">
          <h2>GitHub analysis</h2>
          <p className="cv-muted">{report.codeAnalysis.usedChunks
            ? "Some technical questions reference retrieved code. Only selected source files were analyzed."
            : report.codeAnalysis.repositories.length
              ? "No code references were used. Your questions are based on the resume and job description."
              : "No valid GitHub repository links were found. Your resume report is still available."}</p>
          <ul>{report.codeAnalysis.repositories.map(repo => (
            <li key={repo.repository}><strong>{repo.repository}</strong> — {repo.status === "unavailable"
              ? "Code unavailable" : repo.status === "cached" ? "Existing index reused" : "Source indexed"}</li>
          ))}</ul>
        </section>
      )}
      <PracticeSections key={report.id} report={report} />
    </main>
  );
}

function SkillGaps({ gaps, analysis }: { gaps: SkillGap[]; analysis: SkillAnalysis }) {
  if (analysis === "unavailable") return <p className="cv-muted">We couldn't verify the skill analysis. Try generating the report again.</p>;
  if (analysis === "unspecified") return <p className="cv-muted">No specific skill requirements were identified. Add responsibilities or required skills to the job description.</p>;
  if (analysis === "partial" && !gaps.length) return <p className="cv-muted">Only part of the job description could be verified. No gaps were confirmed in that part.</p>;
  if (!gaps.length) return <p className="cv-muted">No relevant gaps were identified from the available evidence.</p>;
  return (
    <>
      <p className="cv-muted">{gaps.length} {gaps.length === 1 ? "gap" : "gaps"} between the job requirements and the experience shown.</p>
      {analysis === "partial" && <p className="cv-muted">Partial comparison. Some requirements could not be verified.</p>}
      {gaps.map((gap, index) => (
        <details key={gap.skill} className="cv-gap" open={index === 0}>
          <summary>
            <span className={`cv-severity cv-${gap.severity}`}>{gap.severity} priority</span>
            {gap.skill}
            <span className="cv-gap-status">{gapStatus[gap.level]}</span>
          </summary>
          {gap.jobQuote && <p><strong>Job description · {{ required: "Required", role: "Role responsibility", preferred: "Preferred" }[gap.priority]}</strong>“{gap.jobQuote}”</p>}
          {gap.context && gap.context !== gap.evidence && <p><strong>Relevant project work</strong>“{gap.context}”</p>}
          {gap.evidence && <p><strong>{gap.source === "self" ? "Self-description" : "Resume evidence"}</strong>“{gap.evidence}”</p>}
          {!gap.evidence && <p><strong>Resume evidence</strong>No matching example found.</p>}
          {gap.reason && <p><strong>What is missing</strong>{gap.reason}</p>}
          {gap.action && <p><strong>What to practice</strong>{gap.action}</p>}
        </details>
      ))}
    </>
  );
}

function PracticeSections({ report }: { report: Report }) {
  const [scope, setScope] = useState("");
  const projects = report.projects?.filter(project => Array.isArray(project.skillGaps)) ?? [];
  const selected = projects.find(project => project.name === scope);
  return (
    <>
      <section className="cv-card">
        <h2>Skill gaps</h2>
        {projects.length > 0 && (report.skillAnalysis === "complete" || (report.skillAnalysis === "partial" && projects.some(p => p.skillGaps.length))) && (
          <select className="cv-gap-filter" aria-label="Skill gaps for" value={scope}
            onChange={event => setScope(event.target.value)}>
            <option value="">Full resume</option>
            {projects.map(project => <option key={project.name} value={project.name}>{project.name}</option>)}
          </select>
        )}
        <div aria-live="polite">
          <SkillGaps key={scope} gaps={selected?.skillGaps ?? report.skillGaps} analysis={report.skillAnalysis} />
        </div>
      </section>
      <section className="cv-card">
        <h2>Preparation plan</h2>
        {report.preparationPlan.length === 0 && <p className="cv-muted">No preparation steps were generated.</p>}
        {report.preparationPlan.map(({ day, focus, tasks }, index) => (
          <details key={index}>
            <summary>Day {day} · {focus}</summary>
            <ul>{tasks.map((task, taskIndex) => <li key={taskIndex}>{task}</li>)}</ul>
          </details>
        ))}
      </section>
      <Questions title="Technical questions" items={report.technicalQuestions} />
      <Questions title="Behavioral questions" items={report.behavioralQuestions} />
    </>
  );
}
