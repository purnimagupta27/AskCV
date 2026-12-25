import landing from "../landing/LandingPage.module.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate, useParams } from "react-router";
import { API_URL, authClient } from "../../lib/auth-client";
import { ErrorDialog } from "../../components/ErrorDialog";
import { ThemeToggle } from "../../components/ThemeToggle";
import { useAppSelector } from "../../utils/auth-store";
import { ProfileMenu } from "../auth/components/ProfileMenu";
import "./interview.css";

import { ReportWorkspace } from "./ReportWorkspace";
import { reportsApi, roleFromPosting, type Report } from "./reports";
import { ReportDialog } from "./ReportDialog";
import { useInterviewDraft } from "./useInterviewDraft";

type InputError = { messages: string[]; field?: "job" | "resume"; retryable?: boolean };
type AIProvider = "groq";
type AIModel = { id: string; name: string; billing: "free-tier" | "paid-only"; billingNote: string };
type AISettings = {
  providers: Record<AIProvider, boolean>;
  models: Record<AIProvider, AIModel[]>;
  defaultSelection: { provider: AIProvider; model: string } | null;
};
const namesWithKeys = (settings: AISettings): AIProvider[] =>
  (["groq"] as const).filter(provider => settings.providers[provider]);

export function InterviewLayout() {
  const { user, status } = useAppSelector((state) => state.auth);
  const { refetch } = authClient.useSession();
  const preparing = useMatch("/interview");
  const library = useMatch("/interview/reports");
  const navigate = useNavigate();

  if (status === "loading") return <main className="cv-shell" role="status">Checking your session.</main>;
  if (status === "error") return (
    <ErrorDialog title="We couldn't check your session"
      messages={["Check your connection and try again."]}
      dismissLabel="Go home" onDismiss={() => navigate("/", { replace: true })}
      retry={{ label: "Retry connection", run: () => void refetch() }} />
  );
  if (!user) return <Navigate to="/" replace />;
  if (preparing || library) return (
    <div className={landing.page + " cv-prepare"}>
      <header className={landing.bar + (library ? " cv-library-bar" : "")}>
        <div className={landing.identity}>
          <Link to="/interview">AskCV.</Link>
          {library && <span className="cv-header-title">Reports</span>}
        </div>
        <nav aria-label="Main">
          {!library && <Link to="/interview/reports">My Reports</Link>}
          <ThemeToggle />
          <ProfileMenu key={user.id} user={user} />
        </nav>
      </header>
      <Outlet />
    </div>
  );

  return <Outlet />;
}

export function InterviewInput() {
  const navigate = useNavigate();
  const { user } = useAppSelector((state) => state.auth);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const { resume, setResume, job, setJob } = useInterviewDraft(user?.id);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<InputError>();
  const [aiSettings, setAISettings] = useState<AISettings>();
  const [aiSelection, setAISelection] = useState<{ provider: AIProvider; model: string }>();
  const [aiSettingsError, setAISettingsError] = useState("");
  const [settingsAttempt, setSettingsAttempt] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const upload = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setAISettingsError("");
    fetch(`${API_URL}/api/me/ai-settings`, { credentials: "include", cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.message || "Couldn't load your AI settings.");
        return body as AISettings;
      })
      .then(data => {
        if (!active) return;
        setAISettings(data);
        setAISelection(data.defaultSelection ?? undefined);
      })
      .catch(cause => { if (active) setAISettingsError(controller.signal.aborted
        ? "Loading AI settings timed out. Check that the server is running and retry."
        : cause instanceof Error ? cause.message : "Couldn't load your AI settings."); })
      .finally(() => window.clearTimeout(timeout));
    return () => { active = false; controller.abort(); window.clearTimeout(timeout); };
  }, [user?.id, settingsAttempt]);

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
    if (aiSettingsError || !aiSettings) {
      setError({ messages: [aiSettingsError || "Your AI settings are still loading. Please try again shortly."] });
      return;
    }
    if (!resume || !job.trim()) {
      showFieldErrors(
        job.trim() ? "" : "Paste the job requirements and responsibilities.",
        resume ? "" : "Upload your resume as a PDF.",
      );
      return;
    }
    if (!aiSelection || !aiSettings?.providers[aiSelection.provider]) {
      setError({ messages: ["Add a Groq API key in AI settings before generating a report."] });
      return;
    }
    const data = new FormData();
    data.set("resume", resume);
    data.set("jobDescription", job.trim());
    data.set("provider", aiSelection.provider);
    data.set("model", aiSelection.model);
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
      navigate("/interview/result", { state: { report, owner: user?.id, role: roleFromPosting(job) } });
    } catch {
      setError({ messages: ["We couldn't connect to AskCV. Check your connection and try again."], retryable: true });
    } finally {
      window.clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  }

  const configuredProviders = aiSettings ? namesWithKeys(aiSettings) : [];
  const selectedModel = aiSettings && aiSelection
    ? aiSettings.models[aiSelection.provider].find(model => model.id === aiSelection.model)
    : undefined;

  return (
    <main className="cv-input">
      <title>Know what to prepare for | AskCV</title>
      <div className={landing.hero + " cv-intro"}>
        <h1>Know what to prepare for.</h1>
        <p>Get interview questions based on your resume, identify missing skills, and build your preparation plan.</p>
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
          <textarea id="job-description" ref={editor} disabled={busy} rows={2}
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
                  title={resume ? resume.name + " (click to replace)" : "Choose a PDF or drop it here"}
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
                ) : <small id="file-hint"></small>}
              </div>
            </div>
            <div className="cv-toolbar-actions">
              {aiSettings && configuredProviders.length > 0 && aiSelection && (
                <div className="cv-model-controls">
                  {configuredProviders.length > 1 && (
                    <select
                      className="cv-model-select"
                      aria-label="AI provider"
                      value={aiSelection.provider}
                      disabled={busy}
                      onChange={event => {
                        const provider = event.target.value as AIProvider;
                        setAISelection({ provider, model: aiSettings.models[provider][0].id });
                      }}>
                      {configuredProviders.map(provider => <option key={provider} value={provider}>Groq</option>)}
                    </select>
                  )}
                  <select
                    className="cv-model-select"
                    aria-label="AI model"
                    title={selectedModel ? `${selectedModel.billing === "paid-only" ? "Paid model" : "Free tier available"}: ${selectedModel.billingNote}` : undefined}
                    value={aiSelection.model}
                    disabled={busy}
                    onChange={event => setAISelection(current => current ? { ...current, model: event.target.value } : current)}>
                    {aiSettings.models[aiSelection.provider].map(model => (
                      <option key={model.id} value={model.id}>{model.name.split(" · ")[0]}</option>
                    ))}
                  </select>
                </div>
              )}
              {!aiSettings && !aiSettingsError && (
                <span className="cv-model-status" role="status">Loading model…</span>
              )}
              <button type="submit" className={landing.primary} disabled={busy} aria-label="Generate interview report">
                {busy ? <>Generating report <span className="spinner" /></> : <>Generate report
                  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
                    <path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </>}
              </button>
            </div>
          </div>
        </div>
        {busy && <p className="cv-progress" role="status">
          {slow ? "Still working on your report. Keep this page open while you wait."
            : "Preparing your questions and checking skill gaps..."}
        </p>}
      </form>
      {selectedModel?.billing === "paid-only" && (
        <p className="cv-ai-paid" role="status">
          <strong>Paid model.</strong> {selectedModel.billingNote}{" "}
          <button type="button" onClick={() => {
            if (!aiSettings || !aiSelection) return;
            const free = aiSettings.models[aiSelection.provider].find(item => item.billing === "free-tier");
            if (free) setAISelection({ ...aiSelection, model: free.id });
          }}>Switch to a free-tier model</button>
        </p>
      )}
      {aiSettingsError && (
        <p className="cv-ai-error" role="alert">
          {aiSettingsError}{" "}
          <button type="button" onClick={() => setSettingsAttempt(value => value + 1)}>Retry</button>{" "}
          <Link to="/me">Open AI settings</Link>
        </p>
      )}
      {error && <ErrorDialog
        title={error.field ? "Check your details" : "We couldn't generate your report"}
        messages={error.messages}
        onDismiss={dismissError}
        retry={error.retryable ? { label: "Retry report", run: () => form.current?.requestSubmit() } : undefined}
      />}
      <ul className="cv-includes" aria-label="Included in your report">
        {[
          [landing.lavender, "M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16", "Technical questions"],
          [landing.lime, "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 9h10M7 13h6", "Behavioral questions"],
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

export function InterviewResult() {
  const { user } = useAppSelector((state) => state.auth);
  const { id } = useParams();
  const location = useLocation();
  // Saving replaces this history entry with just the ID. Keep the active story
  // mounted until the user leaves, then read the latest data on return.
  const [state] = useState(location.state as { report?: Report; owner?: string; role?: string; savedId?: string } | null);
  const storedId = id ?? state?.savedId;
  if (storedId) return <StoredReport key={user?.id + ":" + storedId} id={storedId} />;
  const report = state?.owner === user?.id ? state?.report : undefined;

  if (!report) return (
    <main className="cv-shell">
      <h1>No report to display</h1>
      <p className="cv-muted">Submit your resume and job description to generate a report.</p>
      <Link className="cv-button" to="/interview">Start interview prep</Link>
    </main>
  );

  return <ReportView key={report.id} initial={{ ...report, targetRole: state?.role }} fresh />;
}

function StoredReport({ id }: { id: string }) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    const controller = new AbortController();
    reportsApi<Report>("/" + encodeURIComponent(id), { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport(data); })
      .catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [id, attempt]);
  if (error) return <ErrorDialog title="Couldn’t open report" messages={[error]}
    onDismiss={() => navigate("/interview/reports", { replace: true })} dismissLabel="My Reports"
    retry={{ label: "Try again", run: () => { setError(""); setAttempt(attempt + 1); } }} />;
  return report ? <ReportView initial={report} /> : <main className="cv-shell" role="status">Loading report…</main>;
}

function ReportView({ initial, fresh = false }: { initial: Report; fresh?: boolean }) {
  const [report, setReport] = useState(initial);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const bookmark = { saved: !!report.isSaved, open: () => setSaving(true) };
  return (
    <>
      <ReportWorkspace report={report} fresh={fresh} bookmark={bookmark}
        onClose={() => navigate(fresh ? "/interview" : "/interview/reports", { replace: true })} />
      {saving && <ReportDialog report={report} onCancel={() => setSaving(false)}
        onDone={info => {
          setSaving(false);
          setReport({ ...report, ...info, matchScore: report.matchScore });
          if (fresh) navigate("/interview/result", { replace: true, state: { savedId: report.id } });
        }} />}
    </>
  );
}
