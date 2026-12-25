import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useTheme } from "../../lib/theme";
import { gapNotice, type ReportContent } from "./report";
import styles from "./ReportWorkspace.module.css";

export type SectionId = "overview" | "technical" | "behavioral" | "skill-gaps" | "plan";

type NavItem = {
  id: SectionId;
  label: string;
  iconPath: string;
  tone: SectionId;
};

const NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    iconPath: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
    tone: "overview",
  },
  {
    id: "technical",
    label: "Technical questions",
    iconPath: "M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16",
    tone: "technical",
  },
  {
    id: "behavioral",
    label: "Behavioral questions",
    iconPath: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 9h10M7 13h6",
    tone: "behavioral",
  },
  {
    id: "skill-gaps",
    label: "Skill gaps",
    iconPath: "M5 20v-5m7 5V9m7 11V4",
    tone: "skill-gaps",
  },
  {
    id: "plan",
    label: "Preparation plan",
    iconPath: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4",
    tone: "plan",
  },
];

const RING_SIZE = 132;
const RING_RADIUS = 56;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type Props = {
  report: ReportContent & { targetRole?: string; title?: string };
  fresh?: boolean;
  embedded?: boolean;
  sample?: boolean;
  section?: SectionId;
  initialSection?: SectionId;
  onSectionChange?: (section: SectionId) => void;
  backLabel?: string;
  onClose?: () => void;
  onExpand?: () => void;
  bookmark?: { saved: boolean; open: () => void };
};

export function ReportWorkspace({
  report,
  fresh = false,
  embedded = false,
  sample = false,
  section: controlledSection,
  initialSection = "overview",
  onSectionChange,
  backLabel: customBackLabel,
  onClose,
  onExpand,
  bookmark,
}: Props) {
  const navigate = useNavigate();
  const [internalSection, setInternalSection] = useState<SectionId>(initialSection);
  const { isLight: light, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const sectionHeadingRef = useRef<HTMLHeadingElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const sidebarNavId = useId();
  const activeHeadingId = useId();

  const section = controlledSection ?? internalSection;

  const gaps = report.skillAnalysis === "unavailable" || report.skillAnalysis === "unspecified"
    ? []
    : report.skillGaps;
  const gapsUnavailable = report.skillAnalysis === "unavailable" || report.skillAnalysis === "unspecified";
  const hasScore = typeof report.matchScore === "number" && Number.isFinite(report.matchScore);
  const clampedScore = hasScore ? Math.max(0, Math.min(100, Math.round(report.matchScore))) : 0;
  const dashOffset = RING_CIRCUMFERENCE * (1 - clampedScore / 100);

  const displayTitle = report.targetRole?.trim() || report.title?.trim() || "Interview preparation report";
  const backLabel = customBackLabel ?? (fresh ? "New report" : "My Reports");

  const counts: Record<SectionId, string | null> = {
    overview: null,
    technical: String(report.technicalQuestions.length),
    behavioral: String(report.behavioralQuestions.length),
    "skill-gaps": gapsUnavailable ? "—" : String(gaps.length),
    plan: report.preparationPlan.length ? `${report.preparationPlan.length}d` : "0d",
  };

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  function selectSection(next: SectionId) {
    if (controlledSection === undefined) setInternalSection(next);
    onSectionChange?.(next);
    setDrawerOpen(false);
    if (!embedded) {
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    } else if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    requestAnimationFrame(() => {
      sectionHeadingRef.current?.focus({ preventScroll: true });
    });
  }

  const currentIndex = NAV_ITEMS.findIndex((item) => item.id === section);
  const prevItem = currentIndex > 0 ? NAV_ITEMS[currentIndex - 1] : null;
  const nextItem = currentIndex < NAV_ITEMS.length - 1 ? NAV_ITEMS[currentIndex + 1] : null;
  const currentNav = NAV_ITEMS[currentIndex];
  const gapNoticeText = gapNotice(report.skillAnalysis, gaps.length);

  return (
    <div
      className={embedded ? `${styles.workspace} ${styles.embedded}` : styles.workspace}
      data-light={light}
    >
      {!embedded && !sample && <title>{`${displayTitle} | AskCV`}</title>}

      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <div className={styles.topbarLeft}>
            {!embedded && !sample ? (
              <Link className={styles.brand} to="/interview">AskCV.</Link>
            ) : onClose ? (
              <button
                type="button"
                className={styles.backButton}
                aria-label={backLabel}
                onClick={onClose}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 12H5m7-7-7 7 7 7" />
                </svg>
                <span className={styles.backText}>{backLabel}</span>
              </button>
            ) : sample ? (
              <span className={styles.sampleBadge}>Sample report</span>
            ) : null}

            <button
              type="button"
              ref={menuButtonRef}
              className={styles.menuTrigger}
              aria-label={`Open report sections (${currentNav.label})`}
              aria-expanded={drawerOpen}
              aria-controls={sidebarNavId}
              onClick={() => setDrawerOpen(true)}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
              <span className={styles.menuTriggerLabel}>{currentNav.label}</span>
            </button>
          </div>

          <div className={styles.topbarRight}>
            {onExpand && (
              <button
                type="button"
                className={styles.expandButton}
                aria-label="View sample full screen"
                onClick={onExpand}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6" />
                </svg>
                <span>Full screen</span>
              </button>
            )}

            {bookmark && (
              <button
                type="button"
                className={styles.saveButton}
                aria-label={bookmark.saved ? "Saved" : "Save Report"}
                title={bookmark.saved ? "Saved" : "Save Report"}
                disabled={bookmark.saved}
                onClick={bookmark.open}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill={bookmark.saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z" />
                </svg>
                <span>{bookmark.saved ? "Saved" : <>Save<span className={styles.longLabel}> Report</span></>}</span>
              </button>
            )}

            <button
              type="button"
              className={styles.iconButton}
              aria-label={light ? "Use dark theme" : "Use light theme"}
              title={light ? "Use dark theme" : "Use light theme"}
              onClick={toggleTheme}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {light ? (
                  <path d="M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z" />
                ) : (
                  <>
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
                  </>
                )}
              </svg>
            </button>

            {!embedded && !sample && (
              <button
                type="button"
                className={styles.closeButton}
                aria-label="Close report"
                title="Go back"
                onClick={() => {
                  if (window.history.length > 1) navigate(-1);
                  else navigate("/interview", { replace: true });
                }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </header>

      {drawerOpen && (
        <button
          type="button"
          className={styles.drawerBackdrop}
          aria-label="Close navigation menu"
          onClick={() => {
            setDrawerOpen(false);
            menuButtonRef.current?.focus();
          }}
        />
      )}

      <div className={styles.shell}>
        <aside
          id={sidebarNavId}
          className={styles.sidebar}
          data-open={drawerOpen}
          aria-label="Report sections"
        >
          <div className={styles.drawerHeader}>
            <span>Report sections</span>
            <button
              type="button"
              className={styles.drawerClose}
              aria-label="Close navigation menu"
              onClick={() => {
                setDrawerOpen(false);
                menuButtonRef.current?.focus();
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="m6 6 12 12M6 18 18 6" />
              </svg>
            </button>
          </div>

          <p className={styles.sidebarLabel}>Sections</p>
          <nav aria-label="Report navigation">
            <ul className={styles.navList}>
              {NAV_ITEMS.map((item) => {
                const active = section === item.id;
                const count = counts[item.id];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={styles.navItem}
                      aria-current={active ? "page" : undefined}
                      onClick={() => selectSection(item.id)}
                    >
                      <span className={styles.navIconWrap} data-tone={item.tone}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={item.iconPath} />
                        </svg>
                      </span>
                      <span className={styles.navText}>{item.label}</span>
                      {count !== null && <span className={styles.navCount}>{count}</span>}
                      <span className={styles.navDot} data-tone={item.tone} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </aside>

        <main ref={mainRef} className={styles.main}>
          <div className={styles.reportHeader}>
            <p className={styles.eyebrow}>Interview preparation</p>
            {embedded ? (
              <h2 className={styles.reportTitle}>{displayTitle}</h2>
            ) : (
              <h1 className={styles.reportTitle}>{displayTitle}</h1>
            )}
            <p className={styles.reportSubtitle}>Personalised from your resume and job description.</p>
          </div>

          {section === "overview" && (
            <section className={styles.overviewStack} aria-label="Report overview">
              <div className={styles.matchCard}>
                <div
                  className={styles.ringWrap}
                  role="img"
                  aria-label={hasScore ? `Resume match score: ${clampedScore} out of 100` : "Resume match score unavailable"}
                >
                  <svg className={styles.ringSvg} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} aria-hidden="true">
                    <circle
                      className={styles.ringTrack}
                      cx={RING_SIZE / 2}
                      cy={RING_SIZE / 2}
                      r={RING_RADIUS}
                    />
                    {hasScore && (
                      <circle
                        className={styles.ringProgress}
                        cx={RING_SIZE / 2}
                        cy={RING_SIZE / 2}
                        r={RING_RADIUS}
                        strokeDasharray={RING_CIRCUMFERENCE}
                        strokeDashoffset={dashOffset}
                        style={{ ["--ring-circumference" as string]: RING_CIRCUMFERENCE }}
                      />
                    )}
                  </svg>
                  <div className={styles.ringLabel} aria-hidden="true">
                    <span className={styles.ringScore}>{hasScore ? clampedScore : "—"}</span>
                    <span className={styles.ringOutOf}>{hasScore ? "out of 100" : "no score"}</span>
                  </div>
                </div>

                <div className={styles.matchCopy}>
                  <h2 ref={sectionHeadingRef} tabIndex={-1}>Resume match</h2>
                  <p>Review your alignment with the job requirements.</p>
                  <button
                    type="button"
                    className={styles.textAction}
                    onClick={() => selectSection("skill-gaps")}
                  >
                    <span>View match breakdown</span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12h14m-6-6 6 6-6 6" />
                    </svg>
                  </button>
                </div>
              </div>

              <div className={styles.summaryGrid} aria-label="Report summary">
                <button type="button" className={styles.summaryCard} onClick={() => selectSection("technical")}>
                  <span className={styles.cardIcon} data-tone="technical" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16" />
                    </svg>
                  </span>
                  <div className={styles.summaryBody}>
                    <span className={styles.summaryValue}>{report.technicalQuestions.length}</span>
                    <span className={styles.summaryLabel}>Technical questions</span>
                  </div>
                </button>

                <button type="button" className={styles.summaryCard} onClick={() => selectSection("behavioral")}>
                  <span className={styles.cardIcon} data-tone="behavioral" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-9l-6 4v-4H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM7 9h10M7 13h6" />
                    </svg>
                  </span>
                  <div className={styles.summaryBody}>
                    <span className={styles.summaryValue}>{report.behavioralQuestions.length}</span>
                    <span className={styles.summaryLabel}>Behavioral questions</span>
                  </div>
                </button>

                <button type="button" className={styles.summaryCard} onClick={() => selectSection("skill-gaps")}>
                  <span className={styles.cardIcon} data-tone="skill-gaps" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 20v-5m7 5V9m7 11V4" />
                    </svg>
                  </span>
                  <div className={styles.summaryBody}>
                    <span className={styles.summaryValue}>{gapsUnavailable ? "—" : gaps.length}</span>
                    <span className={styles.summaryLabel}>Skill gaps</span>
                  </div>
                </button>

                <button type="button" className={styles.summaryCard} onClick={() => selectSection("plan")}>
                  <span className={styles.cardIcon} data-tone="plan" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4" />
                    </svg>
                  </span>
                  <div className={styles.summaryBody}>
                    <span className={styles.summaryValue}>
                      {report.preparationPlan.length} {report.preparationPlan.length === 1 ? "day" : "days"}
                    </span>
                    <span className={styles.summaryLabel}>Preparation plan</span>
                  </div>
                </button>
              </div>

              <div className={styles.startCard}>
                <div className={styles.startCopy}>
                  <h2>Where should you start?</h2>
                  <p>Review your missing skills, then practise questions based on your experience.</p>
                </div>
                <button
                  type="button"
                  className={styles.primaryCta}
                  onClick={() => selectSection("technical")}
                >
                  <span>Start preparing</span>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              </div>
            </section>
          )}

          {(section === "technical" || section === "behavioral") && (() => {
            const isTechnical = section === "technical";
            const questions = isTechnical ? report.technicalQuestions : report.behavioralQuestions;
            const title = isTechnical ? "Technical questions" : "Behavioral questions";
            return (
              <section className={styles.sectionPanel} aria-labelledby={activeHeadingId}>
                <div className={styles.sectionHeadingWrap}>
                  <h2 id={activeHeadingId} ref={sectionHeadingRef} tabIndex={-1} className={styles.sectionHeading}>
                    {title}
                  </h2>
                  <p className={styles.sectionDescription}>
                    {questions.length
                      ? `${questions.length} ${questions.length === 1 ? "question" : "questions"} tailored to your resume. Try answering aloud, then expand each item to compare with the sample answer.`
                      : "No questions were generated for this section."}
                  </p>
                </div>

                {questions.length > 0 ? (
                  <div className={styles.accordionList}>
                    {questions.map(({ question, intention, answer }, index) => (
                      <details key={index} open={index === 0} className={styles.accordionItem}>
                        <summary>
                          <span className={styles.itemNumber}>{String(index + 1).padStart(2, "0")}</span>
                          <span className={styles.itemTitle}>{question}</span>
                          <span className={styles.toggleIndicator} aria-hidden="true" />
                        </summary>
                        <div className={styles.itemContent}>
                          <div className={styles.answerBlock}>
                            <strong className={styles.answerLabel}>What it tests</strong>
                            <p className={styles.answerText}>{intention}</p>
                          </div>
                          <div className={styles.answerBlock}>
                            <strong className={styles.answerLabel}>Sample answer</strong>
                            <p className={styles.answerText}>{answer}</p>
                          </div>
                        </div>
                      </details>
                    ))}
                  </div>
                ) : (
                  <div className={styles.emptyCard}>No questions were generated.</div>
                )}
              </section>
            );
          })()}

          {section === "skill-gaps" && (
            <section className={styles.sectionPanel} aria-labelledby={activeHeadingId}>
              <div className={styles.sectionHeadingWrap}>
                <h2 id={activeHeadingId} ref={sectionHeadingRef} tabIndex={-1} className={styles.sectionHeading}>
                  Skill gaps
                </h2>
                <p className={styles.sectionDescription}>
                  {gaps.length
                    ? `${gaps.length} ${gaps.length === 1 ? "skill" : "skills"} from the job description missing or not verified on your resume.`
                    : "Comparison between the job description requirements and your resume."}
                </p>
              </div>

              {gapNoticeText && <p className={styles.gapNotice}>{gapNoticeText}</p>}

              {gaps.length > 0 ? (
                <div className={styles.gapList}>
                  {gaps.map(({ skill, reason }) => (
                    <article key={skill} className={styles.gapCard}>
                      <h3>{skill}</h3>
                      <p>{reason}</p>
                    </article>
                  ))}
                </div>
              ) : !gapNoticeText ? (
                <div className={styles.emptyCard}>No missing skills were identified.</div>
              ) : null}
            </section>
          )}

          {section === "plan" && (
            <section className={styles.sectionPanel} aria-labelledby={activeHeadingId}>
              <div className={styles.sectionHeadingWrap}>
                <h2 id={activeHeadingId} ref={sectionHeadingRef} tabIndex={-1} className={styles.sectionHeading}>
                  Preparation plan
                </h2>
                <p className={styles.sectionDescription}>
                  {report.preparationPlan.length
                    ? `${report.preparationPlan.length}-day plan focused on your target role and identified skill gaps.`
                    : "No preparation steps were generated."}
                </p>
              </div>

              {report.preparationPlan.length > 0 ? (
                <div className={styles.accordionList}>
                  {report.preparationPlan.map(({ day, focus, tasks }, index) => (
                    <details key={day} open={index === 0} className={styles.accordionItem}>
                      <summary>
                        <span className={styles.dayBadge}>Day {day}</span>
                        <span className={styles.itemTitle}>{focus}</span>
                        <span className={styles.toggleIndicator} aria-hidden="true" />
                      </summary>
                      <div className={styles.planContent}>
                        <ul className={styles.taskList}>
                          {tasks.map((task, i) => (
                            <li key={i}>{task}</li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  ))}
                </div>
              ) : (
                <div className={styles.emptyCard}>No preparation steps were generated.</div>
              )}
            </section>
          )}

          {section !== "overview" && (prevItem || nextItem) && (
            <nav className={styles.sectionPager} aria-label="Section navigation">
              {prevItem ? (
                <button type="button" className={styles.pagerButton} onClick={() => selectSection(prevItem.id)}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M19 12H5m7-7-7 7 7 7" />
                  </svg>
                  <span>{prevItem.label}</span>
                </button>
              ) : <span />}
              {nextItem ? (
                <button type="button" className={styles.pagerButton} onClick={() => selectSection(nextItem.id)}>
                  <span>{nextItem.label}</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              ) : <span />}
            </nav>
          )}
        </main>
      </div>
    </div>
  );
}
