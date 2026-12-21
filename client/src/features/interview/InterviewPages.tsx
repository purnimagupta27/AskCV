import landing from "../landing/LandingPage.module.css";
import { useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { ErrorDialog } from "../../components/ErrorDialog";
import { useAppSelector } from "../../utils/auth-store";
import { SignOutButton } from "../auth/components/SignOutButton";
import "./interview.css";

import { ReportStory } from "./ReportStory";
import { gapNotice, type Question, type ReportContent, type SkillAnalysis, type SkillGap } from "./report";

type Report = ReportContent & { id: string; skillAnalysis: SkillAnalysis };
type InputError = { messages: string[]; field?: "job" | "resume"; retryable?: boolean };

export function InterviewLayout() {
  const { user, status } = useAppSelector((state) => state.auth);
  const { refetch } = authClient.useSession();
  const preparing = useMatch("/interview");
  const navigate = useNavigate();

  if (status === "loading") return <main className="cv-shell" role="status">Checking your session.</main>;
  if (status === "error") return (
    <ErrorDialog title="We couldn't check your session"
      messages={["Check your connection and try again."]}
      dismissLabel="Go home" onDismiss={() => navigate("/", { replace: true })}
      retry={{ label: "Retry connection", run: () => void refetch() }} />
  );
  if (!user) return <Navigate to="/" replace />;
  if (preparing) return (
    <div className={landing.page + " cv-prepare"}>
      <header className={landing.bar}>
        <div className={landing.identity}><Link to="/">AskCV.</Link></div>
        <nav aria-label="Main"><SignOutButton className={landing.outline} /></nav>
      </header>
      <Outlet />
    </div>
  );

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
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<InputError>();
  const form = useRef<HTMLFormElement>(null);
  const upload = useRef<HTMLButtonElement>(null);

  function showFieldErrors(jobMessage: string, resumeMessage: string) {
    setError({
      messages: [jobMessage, resumeMessage].filter(Boolean),
      field: jobMessage ? "job" : "resume",
    });
  }

  function dismissError() {
    setError(undefined);
    if (error?.field === "job") editor.current?.focus();
    else if (error?.field === "resume") upload.current?.focus();
    else form.current?.querySelector<HTMLButtonElement>("button[type=submit]")?.focus();
  }

  function chooseResume(file?: File) {
    if (!file || busy) return;
    if (!file.size || !/\.pdf$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      showFieldErrors("", "Choose a non-empty PDF up to 5 MB.");
      return;
    }
    setResume(file);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!resume || !job.trim()) {
      showFieldErrors(
        job.trim() ? "" : "Paste the job requirements and responsibilities.",
        resume ? "" : "Upload your resume as a PDF.",
      );
      return;
    }
    const data = new FormData();
    data.set("resume", resume);
    data.set("jobDescription", job.trim());
    setError(undefined);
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
        const fields = body?.errors;
        const resumeMessage = typeof fields?.resume === "string" ? fields.resume : "";
        const jobMessage = typeof fields?.jobDescription === "string" ? fields.jobDescription : "";
        if (resumeMessage || jobMessage) {
          showFieldErrors(jobMessage, resumeMessage);
        } else {
          setError({
            messages: [typeof body?.message === "string" && body.message.trim()
              ? body.message : "Please try again in a moment."],
            retryable: response.status === 429 || response.status >= 500,
          });
        }
        return;
      }
      const report: Report = await response.json();
      navigate("/interview/result", { state: { report, owner: user?.id } });
    } catch {
      setError({ messages: ["We couldn't connect to AskCV. Check your connection and try again."], retryable: true });
    } finally {
      window.clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  }

  return (
    <main className="cv-input">
      <title>Prepare for your interview | AskCV</title>
      <div className={landing.hero + " cv-intro"}>
        <h1>Prepare for your next interview.</h1>
        <p>Upload your resume and paste the job description for a personalized interview report.</p>
      </div>
      <form ref={form} onSubmit={submit} aria-busy={busy}>
        <div className="cv-composer"
          onDragOver={event => {
            if (event.dataTransfer.types.includes("Files")) event.preventDefault();
          }}
          onDrop={event => {
            if (!event.dataTransfer.files.length) return;
            event.preventDefault();
            chooseResume(event.dataTransfer.files[0]);
          }}>
          <label htmlFor="job-description">Job description</label>
          <textarea id="job-description" ref={editor} disabled={busy} rows={4}
            placeholder="Paste the company's job description here"
            value={job}
            onChange={event => setJob(event.target.value)}
          />
          <div className="cv-toolbar">
            <div className="cv-upload">
              <input hidden ref={picker} type="file" accept=".pdf,application/pdf"
                onChange={event => {
                  chooseResume(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
              <div className="cv-attachment">
                <button type="button" ref={upload} disabled={busy}
                  aria-label={resume ? "Replace resume " + resume.name : "Upload resume"}
                  aria-describedby={resume ? undefined : "file-hint"}
                  title={resume ? "Replace resume" : "Choose a PDF or drop it here"}
                  onClick={() => picker.current?.click()}>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={resume ? "M14 2H5v20h14V7l-5-5Zm0 0v6h5M9 12h6m-6 4h4" : "M12 5v14M5 12h14"} />
                  </svg>
                  <span>{resume?.name ?? "Upload resume"}</span>
                </button>
                {resume ? (
                  <button type="button" disabled={busy} aria-label="Remove resume"
                    onClick={() => {
                      setResume(undefined);
                      upload.current?.focus();
                    }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <path d="m6 6 12 12M6 18 18 6" />
                    </svg>
                  </button>
                ) : <small id="file-hint">PDF &middot; Up to 5 MB</small>}
              </div>
            </div>
            <button type="submit" className={landing.primary} disabled={busy} aria-label="Generate interview report">
              {busy ? <>Generating report <span className="spinner" /></> : <>Generate report
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </>}
            </button>
          </div>
        </div>
        {busy && <p className="cv-progress" role="status">
          {slow ? "Still working on your report. Keep this page open while you wait."
            : "Preparing your questions and checking skill gaps..."}
        </p>}
      </form>
      {error && <ErrorDialog
        title={error.field ? "Check your details" : "We couldn't generate your report"}
        messages={error.messages}
        onDismiss={dismissError}
        retry={error.retryable ? { label: "Retry report", run: () => form.current?.requestSubmit() } : undefined}
      />}
      <ul className="cv-includes" aria-label="Included in your report">
        {[
          [landing.lavender, "M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16", "10 technical questions"],
          [landing.lime, "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 9h10M7 13h6", "10 behavioral questions"],
          [landing.mint, "M5 20v-5m7 5V9m7 11V4", "Skill gaps"],
          [landing.black, "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4", "7-day prep plan"],
        ].map(([color, path, label]) => (
          <li key={label}>
            <svg className={color} width="30" height="30" viewBox="0 0 24 24" fill="none"
              stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={path} />
            </svg>
            {label}
          </li>
        ))}
      </ul>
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
  const [showStory, setShowStory] = useState(true);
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
      {showStory && <ReportStory report={report} onClose={() => setShowStory(false)} />}
      <header className="cv-result-heading">
        <h1>Your interview <em>report.</em></h1>
        <button className="cv-button" onClick={() => setShowStory(true)}>View full screen</button>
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
  const notice = gapNotice(analysis, gaps.length);
  if (!gaps.length || analysis === "unavailable" || analysis === "unspecified") {
    return <p className="cv-muted">{notice}</p>;
  }
  return (
    <>
      {notice && <p className="cv-muted">{notice}</p>}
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
  const [showTailorNote, setShowTailorNote] = useState(false);
  return (
    <>
      <Questions title="Technical questions" items={report.technicalQuestions} />
      <Questions title="Behavioral questions" items={report.behavioralQuestions} />
      <section className="cv-card">
        <h2>Missing hard skills</h2>
        <div aria-live="polite">
          <SkillGaps gaps={report.skillGaps} analysis={report.skillAnalysis} />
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
    </>
  );
}
