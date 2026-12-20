import { Menu } from "@base-ui/react/menu";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import { SignOutButton } from "../auth/components/SignOutButton";
import "./interview.css";

type Question = { question: string; intention: string; answer: string };
type SkillAnalysis = "partial" | "complete" | "unavailable" | "unspecified";
type SkillGap = { skill: string; reason: string };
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
        !job.trim() && "Job description: Paste the company's requirements and responsibilities.",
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
        <p>Upload your resume and paste a company's job description to see which skills your resume is missing. An optional self-description helps personalize your interview practice.</p>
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
              placeholder={editingJob ? "Paste the company's job description here" : "Tell us about yourself."}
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
      <PracticeSections key={report.id} report={report} />
    </main>
  );
}

function SkillGaps({ gaps, analysis }: { gaps: SkillGap[]; analysis: SkillAnalysis }) {
  if (analysis === "unavailable") return <p className="cv-muted">We couldn't check your skills. Please try again.</p>;
  if (analysis === "unspecified") return <p className="cv-muted">We couldn't identify any specific technical requirements in this posting.</p>;
  if (!gaps.length) return <p className="cv-muted">{analysis === "partial"
    ? "No missing technical skills found in the requirements we could verify."
    : "No missing technical skills found."}</p>;
  return (
    <>
      {analysis === "partial" && <p className="cv-muted">Some details couldn't be verified. These gaps may be incomplete.</p>}
      <ul className="cv-gaps">
        {gaps.map(({ skill, reason }) => {
          const start = reason.indexOf(skill);
          return (
            <li className="cv-gap" key={skill}>
              {start < 0 ? reason : <>{reason.slice(0, start)}<strong>{skill}</strong>{reason.slice(start + skill.length)}</>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function PracticeSections({ report }: { report: Report }) {
  const [scope, setScope] = useState("");
  const [showTailorNote, setShowTailorNote] = useState(false);
  const projects = report.projects?.filter(project => Array.isArray(project.skillGaps)) ?? [];
  const selected = projects.find(project => project.name === scope);
  return (
    <>
      <section className="cv-card">
        <h2>Missing technical skills</h2>
        {projects.length > 0 && (report.skillAnalysis === "complete" || (report.skillAnalysis === "partial" && projects.some(p => p.skillGaps.length))) && (
          <select className="cv-gap-filter" aria-label="Skill gaps for" value={scope}
            onChange={event => setScope(event.target.value)}>
            <option value="">Full resume</option>
            {projects.map(project => <option key={project.name} value={project.name}>{project.name}</option>)}
          </select>
        )}
        <div aria-live="polite">
          <SkillGaps gaps={selected?.skillGaps ?? report.skillGaps} analysis={report.skillAnalysis} />
        </div>
        <div className="cv-tailor">
          <button type="button" className="cv-button" aria-expanded={showTailorNote}
            aria-controls="tailor-note" onClick={() => setShowTailorNote(open => !open)}>
            Tailor my resume
          </button>
          <p id="tailor-note" className="cv-muted" hidden={!showTailorNote}>
            Resume tailoring is coming soon. Your uploaded resume is unchanged.
          </p>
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
