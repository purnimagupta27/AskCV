import { Menu } from "@base-ui/react/menu";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import { SignOutButton } from "../auth/components/SignOutButton";
import "./interview.css";

type Question = { question: string; intention: string; answer: string };
type SkillAnalysis = "complete" | "unavailable" | "unspecified";
type SkillGap = {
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

type Project = { projectId: string; name: string } | (Practice & { name: string });
type Report = Practice & {
  skillAnalysis: SkillAnalysis;
  id: string;
  matchScore: number;
  projects: Project[];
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
  const [editingJob, setEditingJob] = useState(true);
  const [busy, setBusy] = useState(false);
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
    setError("");
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/interview/generate`, {
        method: "POST",
        credentials: "include",
        body: data,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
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
      setError("We couldn't connect to AskCV. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cv-shell cv-input">
      <section className="cv-intro">
        <h1>Prepare for your <em>next interview.</em></h1>
        <p>Add your resume and job description. We'll include each project we find in one report. A self-description is optional.</p>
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
        {error && <p className="auth-error" role="alert">{error}</p>}
        {busy && <p className="cv-muted" role="status">Preparing your overview and finding projects...</p>}
      </form>
    </main>
  );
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
      {report.projects?.length ? (
        <section className="cv-projects">
          <h2>{report.projects.length} {report.projects.length === 1 ? "project" : "projects"} found</h2>
          {report.projects.some(p => "projectId" in p) && (
            <p className="cv-muted">Open a project to generate its questions and seven-day plan. Your practice is saved in this report.</p>
          )}
          {report.projects.map(project => (
            <ProjectPractice key={report.id + ":" + project.name} project={project}
              reportId={report.id} analysis={report.skillAnalysis} />
          ))}
        </section>
      ) : <p className="cv-muted cv-projects">No projects detected. Your practice questions cover the full resume.</p>}
      <h2 className="cv-overview">Overall interview preparation</h2>
      <PracticeSections report={report} analysis={report.skillAnalysis} />
    </main>
  );
}

function ProjectPractice({ project, reportId, analysis }: {
  project: Project; reportId: string; analysis: SkillAnalysis;
}) {
  // Older history entries already contain the full practice section.
  const [practice, setPractice] = useState<Practice | null>("technicalQuestions" in project ? project : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function load() {
    if (practice || active.current || !("projectId" in project)) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    try {
      const url = `${API_URL}/api/interview/${encodeURIComponent(reportId)}/projects/${encodeURIComponent(project.projectId)}/practice`;
      for (let checks = 0; checks < 60 && !controller.signal.aborted; checks++) {
        const response = await fetch(url, {
          method: "POST", credentials: "include", signal: controller.signal,
        });
        if (response.status === 202) {
          // Another tab has already started this project.
          await new Promise(resolve => setTimeout(resolve, 3000));
          continue;
        }
        const body = await response.json().catch(() => null);
        if (!response.ok || !body?.technicalQuestions) {
          setError(body?.message || "Couldn't load this project. Please try again.");
          return;
        }
        setPractice(body);
        return;
      }
      if (!controller.signal.aborted) setError("This project is still being prepared. Check again shortly.");
    } catch {
      if (!controller.signal.aborted) setError("Couldn't connect to AskCV. Please try again.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <details onToggle={event => {
      if (event.target === event.currentTarget && event.currentTarget.open && !error) void load();
    }}>
      <summary>{project.name}</summary>
      {busy && <p role="status" className="cv-muted">Preparing {project.name} practice. You can read the overview while you wait.</p>}
      {error && <div role="alert">
        <p className="auth-error">{error}</p>
        <button className="cv-button" type="button" onClick={() => void load()}>Retry {project.name}</button>
      </div>}
      {practice && <div className="cv-results">
        <PracticeSections report={practice} analysis={analysis} />
      </div>}
    </details>
  );
}

function SkillGaps({ gaps, analysis }: { gaps: SkillGap[]; analysis: SkillAnalysis }) {
  if (analysis === "unavailable") return <p className="cv-muted">We couldn't verify the skill analysis. Try generating the report again.</p>;
  if (analysis === "unspecified") return <p className="cv-muted">No specific skill requirements were identified. Add responsibilities or required skills to the job description.</p>;
  if (!gaps.length) return <p className="cv-muted">No relevant gaps were identified from the available evidence.</p>;
  return (
    <>
      <p className="cv-muted">Priority reflects the job requirements and the examples you shared. Missing evidence doesn't mean you lack a skill.</p>
      {gaps.map(gap => (
        <details key={gap.skill} className="cv-gap">
          <summary>
            <span className={`cv-severity cv-${gap.severity}`}>{gap.severity} priority</span>
            {gap.skill}
          </summary>
          {gap.reason && <p>{gap.reason}</p>}
          {gap.jobQuote && <p><strong>Job description · {{ required: "Required", role: "Role responsibility", preferred: "Preferred" }[gap.priority]}</strong>“{gap.jobQuote}”</p>}
          {gap.context && gap.context !== gap.evidence && <p><strong>Relevant project work</strong>“{gap.context}”</p>}
          {gap.evidence && <p><strong>{gap.source === "self" ? "Self-description" : "Resume evidence"}</strong>“{gap.evidence}”</p>}
          {gap.action && <p><strong>What to practice</strong>{gap.action}</p>}
        </details>
      ))}
    </>
  );
}

function PracticeSections({ report, analysis }: { report: Practice; analysis: SkillAnalysis }) {
  return (
    <>
      <Questions title="Technical questions" items={report.technicalQuestions} />
      <Questions title="Behavioral questions" items={report.behavioralQuestions} />
      <section className="cv-card">
        <h2>Skill gaps</h2>
        <SkillGaps gaps={report.skillGaps} analysis={analysis} />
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
    </>
  );
}
