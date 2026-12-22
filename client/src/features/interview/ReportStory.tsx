import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gapNotice, type ReportContent } from "./report";
import landing from "../landing/LandingPage.module.css";
import styles from "./ReportStory.module.css";

const chapters = [
  { label: "Technical", color: landing.lavender },
  { label: "Behavioral", color: landing.lime },
  { label: "Skill gaps", color: landing.mint },
  { label: "Prep plan", color: landing.black },
];

// The landing preview and both full-screen reports use the same rows.
// Native accordion groups must be unique even when the preview is behind a dialog.
export function ReportChapter({ report, chapter, headingId, sample }: {
  report: ReportContent; chapter: number; headingId: string; sample: boolean;
}) {
  const group = useId();
  const { technicalQuestions, behavioralQuestions, skillAnalysis, skillGaps, preparationPlan } = report;
  if (chapter < 2) {
    const questions = chapter === 0 ? technicalQuestions : behavioralQuestions;
    return (
      <div>
        <h3 id={headingId}>{questions.length} {chapters[chapter].label.toLowerCase()} questions</h3>
        <p>{questions.length ? "Try answering aloud, then compare your approach with the sample." : "No questions were generated."}</p>
        {questions.map(({ question, intention, answer }, index) => (
          <details name={group} key={index} open={index === 0} className={landing.lesson}>
            <summary><span>{String(index + 1).padStart(2, "0")}</span>{question}</summary>
            <p><strong>What it tests</strong>{intention}</p>
            <p><strong>Sample answer</strong>{answer}</p>
          </details>
        ))}
      </div>
    );
  }
  if (chapter === 2) {
    const gaps = skillAnalysis === "unavailable" || skillAnalysis === "unspecified" ? [] : skillGaps;
    const notice = gapNotice(skillAnalysis, gaps.length);
    return (
      <div>
        <h3 id={headingId}>{gaps.length
          ? `${gaps.length} ${gaps.length === 1 ? "skill" : "skills"} missing from the resume`
          : "Skill gaps"}</h3>
        {notice && <p>{notice}</p>}
        {gaps.map(({ skill, reason }) => (
          <p key={skill} className={landing.gap}><strong>{skill}</strong>{reason}</p>
        ))}
      </div>
    );
  }
  return (
    <div>
      <h3 id={headingId}>{preparationPlan.length ? preparationPlan.length + "-day preparation plan" : "Preparation plan"}</h3>
      {!preparationPlan.length && <p>No preparation steps were generated.</p>}
      {sample && <p>Use the task planner to practice testing, accessibility and TypeScript.</p>}
      {preparationPlan.map(({ day, focus, tasks }, index) => (
        <details key={day} name={group} open={index === 0} className={landing.lesson}>
          <summary><span>Day {day}</span>{focus}</summary>
          <ul>{tasks.map((task, i) => <li key={i}>{task}</li>)}</ul>
        </details>
      ))}
    </div>
  );
}

type Props = {
  report: ReportContent;
  sample?: boolean;
  start?: number;
  onClose: () => void;
  bookmark?: { saved: boolean; open: () => void };
};

export function ReportStory({ report, sample = false, start = 0, onClose, bookmark }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [chapter, setChapter] = useState(start);
  const [backward, setBackward] = useState(false);
  const [light, setLight] = useState(true);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const viewer = dialog.current!;
    viewer.showModal();
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReduced(motion.matches);
    const updateVisibility = () => setHidden(document.hidden);
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      viewer.close();
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  const last = chapter === chapters.length - 1;
  const playing = !paused && !hidden && !reduced && !last;

  function goTo(next: number) {
    if (next < 0 || next >= chapters.length || next === chapter) return;
    setBackward(next < chapter);
    setChapter(next);
  }

  return createPortal(
    <dialog ref={dialog} className={styles.viewer} data-light={light} data-playing={playing}
      aria-label={sample ? "Sample interview report" : "Your interview report"}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => {
        pointer.current = { x: event.clientX, y: event.clientY };
        if (event.target instanceof Element && event.target.closest("details")) setPaused(true);
      }}
      onPointerUp={event => {
        const start = pointer.current;
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) {
          pointer.current = null;
        }
      }}
      onPointerCancel={() => { pointer.current = null; }}
      onClick={event => {
        const start = pointer.current;
        pointer.current = null;
        const target = event.target;
        if (!(target instanceof Element) || target.closest("button, details, header, footer, [role=group]")) return;
        if (!start || window.getSelection()?.isCollapsed === false) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        goTo(chapter + (start.x < bounds.left + bounds.width / 2 ? -1 : 1));
      }}
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === "Tab") setPaused(true);
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
        goTo(chapter + (event.key === "ArrowLeft" ? -1 : 1));
      }}>
      <div className={landing.story + " " + styles.layout} data-playing={playing}>
        <header className={styles.tools}>
          <span>Resume match <b>{report.matchScore}/100</b></span>
          <div className={landing.progress} aria-hidden="true">
            {chapters.map(({ label }, i) => (
              <span key={label} data-complete={i < chapter || ((last || reduced) && i === chapter)}>
                {chapter === i && !reduced && !last && (
                  <span className={landing.timer} onAnimationEnd={() => { if (playing) goTo(chapter + 1); }} />
                )}
              </span>
            ))}
          </div>
          {bookmark && <button className={styles.save} aria-label={bookmark.saved ? "Saved" : "Save Report"}
            title={bookmark.saved ? "Saved" : "Save Report"} disabled={bookmark.saved}
            onClick={() => { setPaused(true); bookmark.open(); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path fill={bookmark.saved ? "currentColor" : "none"} d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z" />
            </svg>
            <span>{bookmark.saved ? "Saved" : <>Save<span className={styles.longLabel}> Report</span></>}</span>
          </button>}
          {!reduced && !last && <button aria-label={paused ? "Play report" : "Pause report"}
            onClick={() => setPaused(!paused)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={paused ? "M6 4 20 12 6 20Z" : "M8 5v14M16 5v14"} />
            </svg>
          </button>}
          <button aria-label={light ? "Use dark theme" : "Use light theme"} onClick={() => setLight(!light)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {light ? <path d="M20 14A9 9 0 0 1 10 4a9 9 0 1 0 10 10Z" /> :
                <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></>}
            </svg>
          </button>
          <button aria-label="Close report viewer" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19" /></svg>
          </button>
        </header>
        <div className={landing.chapters} role="group" aria-label="Report chapters">
          {chapters.map(({ label, color }, i) => (
            <button key={label} className={color} aria-pressed={chapter === i} onClick={() => goTo(i)}>{label}</button>
          ))}
        </div>
        <article key={chapter} data-backward={backward} tabIndex={0} aria-labelledby="story-heading"
          onScroll={() => setPaused(true)} onFocus={event => {
            if (event.target !== event.currentTarget || event.currentTarget.matches(":focus-visible")) setPaused(true);
          }}>
          <ReportChapter report={report} chapter={chapter} headingId="story-heading" sample={sample} />
        </article>
        <footer className={landing.controls}>
          <button disabled={chapter === 0} onClick={() => goTo(chapter - 1)}>Back</button>
          <button onClick={last ? onClose : () => goTo(chapter + 1)}>
            {last ? "Done" : chapters[chapter + 1].label}
            {!last && <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>}
          </button>
        </footer>
      </div>
    </dialog>, document.body,
  );
}
