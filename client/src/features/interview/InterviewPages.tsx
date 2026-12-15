import { useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import "./interview.css";

type Question = { question: string; intention: string; answer: string };
type Report = {
  id: string;
  matchScore: number;
  technicalQuestions: Question[];
  behavioralQuestions: Question[];
  skillGaps: { skill: string; severity: "low" | "medium" | "high" }[];
  preparationPlan: { day: number; focus: string; tasks: string[] }[];
};

export function InterviewLayout() {
  const { user, status } = useAppSelector((state) => state.auth);
  const { refetch } = authClient.useSession();

  if (status === "loading") return <main className="cv-shell" role="status">Checking your session…</main>;
  if (status === "error") return (
    <main className="cv-shell">
      <p role="alert">We couldn’t check your session.</p>
      <button className="cv-button" onClick={() => void refetch()}>Retry connection</button>
    </main>
  );
  if (!user) return <Navigate to="/auth" replace />;

  return (
    <>
      <header className="cv-nav">
        <Link className="brand" to="/interview">AskCV<span className="heading-dot">.</span></Link>
        <Link to="/auth">Account</Link>
      </header>
      <Outlet />
    </>
  );
}

export function InterviewInput() {
  const navigate = useNavigate();
  const { user } = useAppSelector((state) => state.auth);
  const [filename, setFilename] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const file = data.get("resume");
    const job = String(data.get("jobDescription") ?? "").trim();
    if (!(file instanceof File) || !file.size || !/\.pdf$/i.test(file.name)) {
      setError("Choose a PDF resume.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Choose a PDF that is 5 MB or smaller.");
      return;
    }
    if (!job) {
      setError("Enter a job description.");
      return;
    }
    data.set("jobDescription", job);
    data.set("selfDescription", String(data.get("selfDescription") ?? "").trim());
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
        setError(body?.message || "We couldn’t generate your report. Please try again.");
        return;
      }
      const report: Report = await response.json();
      navigate("/interview/result", { state: { report, owner: user?.id } });
    } catch {
      setError("We couldn’t connect to AskCV. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cv-shell cv-input">
      <section className="cv-intro">
        <h1>Prepare for your <em>next interview.</em></h1>
        <p>Get a match score, practice questions, and a study plan tailored to your resume and the role.</p>
      </section>
      <form className="cv-card cv-form" onSubmit={submit} aria-busy={busy}>
        <h2>Interview details</h2>
        <fieldset disabled={busy}>
          <label htmlFor="resume">Resume <small>Required</small></label>
          <div className="cv-upload">
            <input id="resume" name="resume" type="file" accept=".pdf,application/pdf" required aria-describedby="resume-hint" onChange={(event) => setFilename(event.target.files?.[0]?.name ?? "")} />
            <span id="resume-hint">{filename ? `Selected: ${filename}` : "PDF up to 5 MB"}</span>
          </div>
          <label htmlFor="jobDescription">Job description <small>Required</small></label>
          <textarea id="jobDescription" name="jobDescription" rows={5} required placeholder="Paste the role, responsibilities, and requirements." />
          <label htmlFor="selfDescription">About you <small>Optional</small></label>
          <textarea id="selfDescription" name="selfDescription" rows={3} placeholder="Add experience or projects you want to highlight." />
        </fieldset>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="cv-button" type="submit" disabled={busy}>{busy ? "Generating report…" : "Generate interview report"}</button>
        {busy && <p className="cv-muted" role="status">AskCV is reviewing your resume and preparing your report.</p>}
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
      <Questions title="Technical questions" items={report.technicalQuestions} />
      <Questions title="Behavioral questions" items={report.behavioralQuestions} />
      <section className="cv-card">
        <h2>Skill gaps</h2>
        {report.skillGaps.length ? <ul className="cv-gaps">{report.skillGaps.map(({ skill, severity }, index) => (
          <li key={index}>{skill}<span className={`cv-severity cv-${severity}`}>{severity}</span></li>
        ))}</ul> : <p className="cv-muted">No skill gaps were identified.</p>}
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
    </main>
  );
}
