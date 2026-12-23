import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAppSelector } from "../../utils/auth-store";
import { ErrorDialog } from "../../components/ErrorDialog";
import { ReportDialog } from "./ReportDialog";
import { reportsApi, saveReport, type ReportInfo, type ReportList } from "./reports";
import styles from "./Reports.module.css";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function MyReports() {
  const owner = useAppSelector(state => state.auth.user?.id);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  return <main className={styles.dashboard}>
    <title>My Reports | AskCV</title>
    <div className={styles.heading}>
      <h2>My Reports</h2>
      <label className={styles.search}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
        </svg>
        <input type="search" aria-label="Search reports" placeholder="Search by title or role"
          maxLength={100} value={search} onChange={e => setSearch(e.target.value)} />
      </label>
    </div>
    <ReportCards key={owner} query={query} clear={() => { setSearch(""); setQuery(""); }} />
  </main>;
}

function ReportCards({ query, clear }: { query: string; clear: () => void }) {
  const [page, setPage] = useState<ReportList>();
  const [before, setBefore] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rename, setRename] = useState<ReportInfo>();
  const [removed, setRemoved] = useState<ReportInfo>();
  const [lastQuery, setLastQuery] = useState(query);
  if (lastQuery !== query) {
    setLastQuery(query);
    setBefore(null);
    setPage(undefined);
    setLoading(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query });
    if (before) params.set("before", before);
    reportsApi<ReportList>("?" + params, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setPage(old => before && old ? { ...result, items: [...old.items, ...result.items] } : result);
      setLoading(false);
    }).catch(e => {
      if (controller.signal.aborted) return;
      setLoading(false);
      setError(e.message);
    });
    return () => controller.abort();
  }, [query, before, version]);

  useEffect(() => {
    if (!removed || busy || error) return;
    const timer = setTimeout(() => setRemoved(undefined), 10000);
    return () => clearTimeout(timer);
  }, [removed, busy, error]);

  function reload() {
    setLoading(true);
    setBefore(null);
    setVersion(v => v + 1);
  }
  async function changeSaved(item: ReportInfo, restore: boolean) {
    setBusy(true);
    try {
      if (restore) {
        await saveReport(item.id, item);
        setRemoved(undefined);
        reload();
      } else {
        await reportsApi("/" + item.id + "/save", { method: "DELETE" });
        setRemoved(item);
        setPage(old => old && { ...old, items: old.items.filter(r => r.id !== item.id) });
        if (page?.items.length === 1 && page.next) reload();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Try again.");
    } finally { setBusy(false); }
  }

  return <>
    {page && page.items.length > 0 && <div className={styles.grid}>
      {page.items.map(item => {
        const showRole = item.targetRole.trim().toLowerCase() !== item.title.trim().toLowerCase();
        return <article key={item.id} className={styles.card}>
          <div className={styles.row}>
            <time dateTime={item.createdAt}>{dateFormat.format(new Date(item.createdAt))}</time>
            <CardMenu item={item} disabled={busy || loading} rename={() => setRename(item)}
              remove={() => void changeSaved(item, false)} />
          </div>
          <div className={styles.body}>
            <h2>{item.title}</h2>
            {showRole && <p>{item.targetRole}</p>}
          </div>
          <div className={styles.scoreBlock}>
            {item.matchScore == null ? (
              <span className={styles.scoreLabel}>No score</span>
            ) : <>
              <div className={styles.scoreValue}>
                <strong>{item.matchScore}</strong>
                <span>/100 match</span>
              </div>
              <div className={styles.meter} role="progressbar" aria-label="Match score"
                aria-valuenow={item.matchScore} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${Math.max(0, Math.min(100, item.matchScore))}%` }} />
              </div>
            </>}
          </div>
          <Link className={styles.openLink} to={"/interview/reports/" + item.id}>
            <span>Open Report</span>
            <span className={styles.arrow} aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </Link>
        </article>;
      })}
    </div>}
    {loading ? <p role="status" className={styles.center}>Loading reports…</p>
      : !page ? <button className={styles.more} onClick={reload}>Retry loading reports</button>
      : page.next ? <button className={styles.more} disabled={busy}
        onClick={() => {
          setLoading(true);
          if (before === page.next) setVersion(v => v + 1);
          else setBefore(page.next);
        }}>Load more</button>
      : !page.items.length && <div className={styles.empty}>
        <h3>{query ? "No matching reports" : "No saved reports yet"}</h3>
        {query ? <button onClick={clear}>Clear search</button> : <>
          <p>Choose Save Report after generating a report to find it here.</p>
          <Link to="/interview">Generate Report</Link>
        </>}
      </div>}
    {rename && <ReportDialog rename report={rename} onCancel={() => setRename(undefined)}
      onDone={updated => {
        setRename(undefined);
        if (query) reload();
        else setPage(old => old && { ...old, items: old.items.map(i => i.id === updated.id ? updated : i) });
      }} />}
    {removed && <div role="status" className={styles.toast}>
      <span>Removed from Saved</span>
      <button disabled={busy || loading} onClick={() => void changeSaved(removed, true)}>Undo</button>
    </div>}
    {error && <ErrorDialog title="My Reports" messages={[error]} onDismiss={() => setError("")} />}
  </>;
}

function CardMenu({ item, disabled, rename, remove }: {
  item: ReportInfo; disabled: boolean; rename: () => void; remove: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return <div className={styles.menu} ref={menu}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    onKeyDown={e => { if (e.key === "Escape") { setOpen(false); menu.current?.querySelector("button")?.focus(); } }}>
    <button disabled={disabled} aria-label={"Actions for " + item.title} aria-expanded={open}
      onClick={() => setOpen(!open)}>•••</button>
    {open && <div>
      <button disabled={disabled} onClick={() => { setOpen(false); rename(); }}>Rename</button>
      <button disabled={disabled} onClick={() => { setOpen(false); remove(); }}>Remove from Saved</button>
    </div>}
  </div>;
}
