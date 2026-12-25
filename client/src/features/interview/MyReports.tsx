import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useAppSelector } from "../../utils/auth-store";
import { ErrorDialog } from "../../components/ErrorDialog";
import { ReportDialog } from "./ReportDialog";
import { reportsApi, saveReport, type ReportInfo, type ReportList } from "./reports";
import styles from "./Reports.module.css";

type SortOption = "newest" | "oldest" | "highest" | "lowest";

type SummaryStats = {
  totalLabel: string;
  highestMatch: number | null;
  latestDate: string | null;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function getValidScore(score: number | null | undefined): number | null {
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  if (score < 0 || score > 100) return null;
  return Math.round(score);
}

function getValidTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function computeSummary(items: ReportInfo[], hasMore: boolean): SummaryStats {
  const validScores = items
    .map((item) => getValidScore(item.matchScore))
    .filter((score): score is number => score !== null);

  let latestMs: number | null = null;
  for (const item of items) {
    const ms = getValidTimestamp(item.createdAt);
    if (ms !== null && (latestMs === null || ms > latestMs)) latestMs = ms;
  }

  return {
    totalLabel: hasMore ? `${items.length}+` : String(items.length),
    highestMatch: validScores.length ? Math.max(...validScores) : null,
    latestDate: latestMs !== null ? dateFormat.format(new Date(latestMs)) : null,
  };
}

function sortReports(items: ReportInfo[], sort: SortOption): ReportInfo[] {
  const list = [...items];
  list.sort((a, b) => {
    if (sort === "newest" || sort === "oldest") {
      const aTime = getValidTimestamp(a.createdAt);
      const bTime = getValidTimestamp(b.createdAt);
      if (aTime === null && bTime === null) return 0;
      if (aTime === null) return 1;
      if (bTime === null) return -1;
      return sort === "newest" ? bTime - aTime : aTime - bTime;
    }
    const aScore = getValidScore(a.matchScore);
    const bScore = getValidScore(b.matchScore);
    if (aScore === null && bScore === null) return 0;
    if (aScore === null) return 1;
    if (bScore === null) return -1;
    return sort === "highest" ? bScore - aScore : aScore - bScore;
  });
  return list;
}

export function MyReports() {
  const owner = useAppSelector((state) => state.auth.user?.id);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState<SortOption>("newest");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  function openSearch() {
    setSearchOpen(true);
    requestAnimationFrame(() => searchInputRef.current?.focus());
  }

  function clearSearch(closeInput = false) {
    setSearch("");
    setQuery("");
    if (closeInput) {
      setSearchOpen(false);
      searchTriggerRef.current?.focus();
    } else {
      searchInputRef.current?.focus();
    }
  }

  return (
    <main className={styles.workspace}>
      <title>My Reports | AskCV</title>

      <header className={styles.pageHeader}>
        <div className={styles.headerCopy}>
          <h1>Your workspace.</h1>
          <p>All your interview preparation in one place.</p>
        </div>
        <Link className={styles.newReportButton} to="/interview">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span>New report</span>
        </Link>
      </header>

      <ReportsContent
        key={owner}
        query={query}
        sort={sort}
        searchControls={
          <div className={styles.controls}>
            {searchOpen || search ? (
              <div className={styles.searchBox}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m15.5 15.5 4.5 4.5" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Search reports by title or role"
                  placeholder="Search by title or role"
                  maxLength={100}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      if (search) clearSearch(false);
                      else clearSearch(true);
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.searchClear}
                  aria-label={search ? "Clear search" : "Close search"}
                  onClick={() => clearSearch(true)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="m6 6 12 12M6 18 18 6" />
                  </svg>
                </button>
              </div>
            ) : (
              <button
                ref={searchTriggerRef}
                type="button"
                className={styles.iconButton}
                aria-label="Search reports"
                aria-expanded={false}
                onClick={openSearch}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="10.5" cy="10.5" r="6.5" />
                  <path d="m15.5 15.5 4.5 4.5" />
                </svg>
              </button>
            )}

            <div className={styles.sortWrap}>
              <label htmlFor="reports-sort" className={styles.srOnly}>Sort reports</label>
              <select
                id="reports-sort"
                className={styles.sortSelect}
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOption)}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="highest">Highest match</option>
                <option value="lowest">Lowest match</option>
              </select>
              <svg className={styles.sortChevron} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </div>
          </div>
        }
        clear={() => clearSearch(false)}
      />
    </main>
  );
}

function ReportsContent({
  query,
  sort,
  searchControls,
  clear,
}: {
  query: string;
  sort: SortOption;
  searchControls: React.ReactNode;
  clear: () => void;
}) {
  const [page, setPage] = useState<ReportList>();
  const latestPageRef = useRef<ReportList | undefined>(undefined);
  const [summary, setSummary] = useState<SummaryStats | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [rename, setRename] = useState<ReportInfo>();
  const [removed, setRemoved] = useState<ReportInfo>();
  const [lastQuery, setLastQuery] = useState(query);

  if (lastQuery !== query) {
    setLastQuery(query);
    setBefore(null);
    setPage(undefined);
    setLoadError("");
    setLoading(true);
  }

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query });
    if (before) params.set("before", before);
    reportsApi<ReportList>("?" + params, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        const old = before ? latestPageRef.current : undefined;
        const merged = old ? { ...result, items: [...old.items, ...result.items] } : result;
        latestPageRef.current = merged;
        setPage(merged);
        if (!query) setSummary(computeSummary(merged.items, !!merged.next));
        setLoadError("");
        setLoading(false);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setLoadError(e instanceof Error ? e.message : "Couldn’t load your reports. Please try again.");
        setLoading(false);
      });
    return () => controller.abort();
  }, [query, before, version]);

  useEffect(() => {
    if (!removed || busy || actionError) return;
    const timer = setTimeout(() => setRemoved(undefined), 10000);
    return () => clearTimeout(timer);
  }, [removed, busy, actionError]);

  const sortedItems = useMemo(
    () => (page ? sortReports(page.items, sort) : []),
    [page, sort],
  );

  function reload() {
    setLoading(true);
    setLoadError("");
    setBefore(null);
    setVersion((v) => v + 1);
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
        const current = latestPageRef.current;
        if (current) {
          const items = current.items.filter((r) => r.id !== item.id);
          const nextPage = { ...current, items };
          latestPageRef.current = nextPage;
          setPage(nextPage);
          if (!query) setSummary(computeSummary(items, !!current.next));
          if (current.items.length === 1 && current.next) reload();
        }
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const showInitialSkeleton = loading && !page;
  const showSummarySkeleton = !summary && loading;

  return (
    <>
      <section className={styles.summaryBar} aria-label="Workspace summary">
        {showSummarySkeleton ? (
          <>
            <div className={styles.stat}>
              <span className={styles.skeletonLabel} aria-hidden="true" />
              <span className={styles.skeletonValue} aria-hidden="true" />
            </div>
            <div className={styles.stat}>
              <span className={styles.skeletonLabel} aria-hidden="true" />
              <span className={styles.skeletonValue} aria-hidden="true" />
            </div>
            <div className={styles.stat}>
              <span className={styles.skeletonLabel} aria-hidden="true" />
              <span className={styles.skeletonValueWide} aria-hidden="true" />
            </div>
          </>
        ) : (
          <>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Saved reports</span>
              <strong className={styles.statValue}>{summary ? summary.totalLabel : "—"}</strong>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Highest match</span>
              <strong className={summary?.highestMatch !== null && summary?.highestMatch !== undefined ? styles.statValueGreen : styles.statValueMuted}>
                {summary?.highestMatch !== null && summary?.highestMatch !== undefined
                  ? `${summary.highestMatch}/100`
                  : "Unavailable"}
              </strong>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Latest activity</span>
              <strong className={summary?.latestDate ? styles.statValue : styles.statValueMuted}>
                {summary?.latestDate ?? "—"}
              </strong>
            </div>
          </>
        )}
      </section>

      <section className={styles.reportsSection} aria-labelledby="recent-reports-heading">
        <div className={styles.sectionHeader}>
          <h2 id="recent-reports-heading">Recent reports</h2>
          {searchControls}
        </div>

        {showInitialSkeleton ? (
          <div className={styles.tableWrap} role="status" aria-label="Loading reports">
            <div className={styles.skeletonRows}>
              {[0, 1, 2, 3].map((row) => (
                <div key={row} className={styles.skeletonRow} aria-hidden="true">
                  <span className={styles.skeletonName} />
                  <span className={styles.skeletonMatch} />
                  <span className={styles.skeletonDate} />
                  <span className={styles.skeletonAction} />
                </div>
              ))}
            </div>
          </div>
        ) : loadError && !page ? (
          <div className={styles.stateBox} role="alert">
            <h3>Couldn’t load your reports</h3>
            <p>{loadError}</p>
            <button type="button" className={styles.primaryAction} onClick={reload}>
              Retry
            </button>
          </div>
        ) : sortedItems.length > 0 ? (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col" className={styles.colName}>Report name</th>
                    <th scope="col" className={styles.colMatch}>Match</th>
                    <th scope="col" className={styles.colDate}>Created</th>
                    <th scope="col" className={styles.colActions}>
                      <span className={styles.srOnly}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedItems.map((item) => {
                    const score = getValidScore(item.matchScore);
                    const createdTs = getValidTimestamp(item.createdAt);
                    const showRole = item.targetRole.trim().toLowerCase() !== item.title.trim().toLowerCase();
                    return (
                      <tr key={item.id} className={styles.row}>
                        <td className={styles.cellName}>
                          <Link className={styles.reportLink} to={"/interview/reports/" + item.id}>
                            <svg className={styles.docIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
                              <path d="M14 2v6h6M9 13h6M9 17h4" />
                            </svg>
                            <span className={styles.nameText}>
                              <span className={styles.reportTitle}>{item.title}</span>
                              {showRole && <span className={styles.reportRole}>{item.targetRole}</span>}
                            </span>
                          </Link>
                        </td>

                        <td className={styles.cellMatch}>
                          {score !== null ? (
                            <div className={styles.matchCell}>
                              <span className={styles.matchScore}>{score}/100</span>
                              <div
                                className={styles.matchBar}
                                role="progressbar"
                                aria-label={`Match score ${score} out of 100`}
                                aria-valuenow={score}
                                aria-valuemin={0}
                                aria-valuemax={100}
                              >
                                <span style={{ width: `${score}%` }} />
                              </div>
                            </div>
                          ) : (
                            <span className={styles.unavailable}>Unavailable</span>
                          )}
                        </td>

                        <td className={styles.cellDate}>
                          {createdTs !== null ? (
                            <time dateTime={item.createdAt}>{dateFormat.format(new Date(createdTs))}</time>
                          ) : (
                            "—"
                          )}
                        </td>

                        <td className={styles.cellActions}>
                          <RowMenu
                            item={item}
                            disabled={busy || loading}
                            rename={() => setRename(item)}
                            remove={() => void changeSaved(item, false)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {loadError && (
              <div className={styles.inlineError} role="alert">
                <span>{loadError}</span>
                <button type="button" onClick={reload}>Retry</button>
              </div>
            )}

            {page?.next && (
              <button
                type="button"
                className={styles.loadMore}
                disabled={busy || loading}
                onClick={() => {
                  setLoading(true);
                  setLoadError("");
                  if (before === page.next) setVersion((v) => v + 1);
                  else setBefore(page.next);
                }}
              >
                {loading ? "Loading…" : "Load more"}
              </button>
            )}
          </>
        ) : query ? (
          <div className={styles.stateBox}>
            <h3>No matching reports found.</h3>
            <p>Try searching with a different report title or target role.</p>
            <button type="button" className={styles.secondaryAction} onClick={clear}>
              Clear search
            </button>
          </div>
        ) : (
          <div className={styles.stateBox}>
            <h3>Your preparation starts here.</h3>
            <p>Create your first personalised interview report. Your saved reports will appear here.</p>
            <Link className={styles.primaryAction} to="/interview">
              Create my first report
            </Link>
          </div>
        )}
      </section>

      {rename && (
        <ReportDialog
          rename
          report={rename}
          onCancel={() => setRename(undefined)}
          onDone={(updated) => {
            setRename(undefined);
            if (query) {
              reload();
            } else if (latestPageRef.current) {
              const current = latestPageRef.current;
              const items = current.items.map((i) => (i.id === updated.id ? updated : i));
              const nextPage = { ...current, items };
              latestPageRef.current = nextPage;
              setPage(nextPage);
              setSummary(computeSummary(items, !!current.next));
            }
          }}
        />
      )}

      {removed && (
        <div role="status" className={styles.toast}>
          <span>Removed from Saved</span>
          <button type="button" disabled={busy || loading} onClick={() => void changeSaved(removed, true)}>
            Undo
          </button>
        </div>
      )}

      {actionError && (
        <ErrorDialog title="My Reports" messages={[actionError]} onDismiss={() => setActionError("")} />
      )}
    </>
  );
}

function RowMenu({
  item,
  disabled,
  rename,
  remove,
}: {
  item: ReportInfo;
  disabled: boolean;
  rename: () => void;
  remove: () => void;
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

  return (
    <div
      className={styles.menu}
      ref={menu}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          setOpen(false);
          menu.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={"Actions for " + item.title}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className={styles.menuPopover}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              rename();
            }}
          >
            Rename
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              remove();
            }}
          >
            Remove from Saved
          </button>
        </div>
      )}
    </div>
  );
}
