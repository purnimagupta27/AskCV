import { useLayoutEffect, useRef, useState } from "react";
import { reportsApi, saveReport, type ReportInfo } from "./reports";
import styles from "./Reports.module.css";

export function ReportDialog({ report, rename = false, onDone, onCancel }: {
  report: Partial<ReportInfo> & { id: string };
  rename?: boolean;
  onDone: (item: ReportInfo) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState(report.title ?? "");
  const [role, setRole] = useState(report.targetRole ?? "");
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const name = title.trim() || role.trim();
      const result = rename
        ? await reportsApi<ReportInfo>("/" + report.id, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: name }),
        })
        : await saveReport(report.id, { title: name, targetRole: role.trim() });
      onDone(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
      setBusy(false);
    }
  }

  return <dialog className={styles.dialog} ref={dialog} aria-labelledby="report-dialog-title"
    onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}>
    <form onSubmit={e => { e.preventDefault(); void submit(); }}>
      <h2 id="report-dialog-title">{rename ? "Rename report" : "Save to My Reports"}</h2>
      {!rename && <label>Target role
        <input required maxLength={100} disabled={busy} value={role} placeholder="e.g. Frontend Developer"
          onChange={e => setRole(e.target.value)} />
      </label>}
      <label>Report title
        <input required={rename} maxLength={100} disabled={busy} value={title}
          placeholder={role.trim() || "Defaults to the target role"} onChange={e => setTitle(e.target.value)} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
        <button disabled={busy || !(rename ? title : role).trim()}>
          {busy ? "Saving…" : rename ? "Save changes" : "Save Report"}
        </button>
      </div>
    </form>
  </dialog>;
}
