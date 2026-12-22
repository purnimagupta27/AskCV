import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gapNotice, type ReportContent } from "./report";
import styles from "./ReportStory.module.css";

const sections = ["Technical questions", "Behavioral questions", "Skill gaps", "Preparation plan"];
const labels = ["Technical", "Behavioral", "Skill gaps", "Prep plan"];

type Position = { chapter: number; index: number; answer: boolean };

type Props = {
  report: ReportContent;
  sample?: boolean;
  start?: number;
  onClose: () => void;
};

export function ReportStory({ report, sample, start = 0, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const [chapter, setChapter] = useState(start);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState(false);
  const [outgoing, setOutgoing] = useState<Position | null>(null);
  const [backward, setBackward] = useState(false);
  const [light, setLight] = useState(true);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const viewer = dialog.current!;
    viewer.showModal();
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => {
      setReduced(motion.matches);
      if (motion.matches) setOutgoing(null);
    };
    const updateVisibility = () => setHidden(document.hidden);
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      viewer.close();
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  const { technicalQuestions, behavioralQuestions, skillGaps, preparationPlan, skillAnalysis } = report;
  const gaps = skillAnalysis === "unavailable" || skillAnalysis === "unspecified" ? [] : skillGaps;
  const chapters = [technicalQuestions, behavioralQuestions, gaps, preparationPlan];
  // Even an empty section has a page explaining why there are no items.
  const counts = chapters.map(items => Math.max(1, items.length));
  const count = counts[chapter];
  const last = chapter === sections.length - 1 && index === count - 1;
  const playing = !paused && !hidden && !reduced && !last;

  function goTo(section: number, item: number) {
    if (chapter === section && item === index) return;
    setBackward(section < chapter || (section === chapter && item < index));
    setOutgoing(reduced ? null : { chapter, index, answer });
    setChapter(section);
    setIndex(item);
    setAnswer(false);
  }

  function advance() {
    if (last) return;
    if (index + 1 < count) goTo(chapter, index + 1);
    else goTo(chapter + 1, 0);
  }

  function previous() {
    if (index > 0) goTo(chapter, index - 1);
    else if (chapter > 0) goTo(chapter - 1, counts[chapter - 1] - 1);
  }

  function slide({ chapter, index, answer }: Position, leaving: boolean) {
    const count = counts[chapter];
    const question = [technicalQuestions, behavioralQuestions][chapter]?.[index];
    const gap = chapter === 2 ? gaps[index] : undefined;
    const notice = chapter === 2 ? gapNotice(skillAnalysis, gaps.length) : "";
    const day = chapter === 3 ? preparationPlan[index] : undefined;
    const title = question?.question ?? gap?.skill ?? day?.focus ?? sections[chapter];
    return (
      <div key={chapter + "-" + index} className={styles.slide} inert={leaving}
        aria-hidden={leaving || undefined}
        onAnimationEnd={event => {
          if (leaving && event.target === event.currentTarget) setOutgoing(null);
        }}>
        <div className={styles.dial} aria-hidden="true">
          <svg className={styles.sweep} viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42.5" pathLength="100" />
          </svg>
          <span>{String(day?.day ?? index + 1).padStart(2, "0")}<i /></span>
        </div>
        <div className={styles.content} tabIndex={0}
          onScroll={() => { if (!leaving) setPaused(true); }}>
          <div className={styles.copy}>
            <p className={styles.counter}>{chapters[chapter].length
              ? `${chapter < 2 ? "Question" : chapter === 2 ? "Skill" : "Day"} ${index + 1} of ${count}`
              : "Summary"}</p>
            <h2>{title}</h2>
            {question && <>
              <button className={styles.reveal} aria-expanded={answer} aria-controls={leaving ? undefined : "story-answer"}
                onClick={() => { setPaused(true); setAnswer(!answer); }}>
                {answer ? "Hide answer" : "Show answer"} <span aria-hidden="true">{answer ? "−" : "+"}</span>
              </button>
              <div hidden={!answer} id={leaving ? undefined : "story-answer"} data-answer="">
                <p><b>What it tests</b>{question.intention}</p>
                <p><b>Suggested answer</b>{question.answer}</p>
              </div>
            </>}
            {chapter < 2 && !question && <p>No questions were generated.</p>}
            {gap && <p>{gap.reason}</p>}
            {notice && <p>{notice}</p>}
            {day && <ul>{day.tasks.map((task, i) => <li key={i}>{task}</li>)}</ul>}
            {chapter === 3 && !day && <p>No preparation steps were generated.</p>}
          </div>
        </div>
      </div>
    );
  }

  return createPortal(
    <dialog ref={dialog} className={styles.viewer} data-light={light} data-playing={playing}
      aria-label={sample ? "Sample interview report" : "Your interview report"}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onPointerDown={event => {
        pointer.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={event => {
        // Touch browsers can shift the synthetic click towards a nearby target.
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
        if (!(target instanceof Element) || target.closest("button, nav, [data-answer], [data-controls]")) return;
        if (!start || window.getSelection()?.isCollapsed === false) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (start.x < bounds.left + bounds.width / 2) previous();
        else advance();
      }}
      onKeyDown={event => {
        if (event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key === "Tab") setPaused(true);
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        // The answer button is replaced on each slide. Keep keyboard focus on a stable element.
        event.currentTarget.focus({ preventScroll: true });
        if (event.key === "ArrowLeft") previous();
        else advance();
      }}>
      <div className={styles.layout}>
        <nav className={styles.progress} aria-label="Report sections">
          {sections.map((name, i) => (
            <button key={name} aria-label={name} aria-current={chapter === i ? "step" : undefined}
              onClick={() => goTo(i, 0)}>
              <span className={styles.track} style={{ maskSize: 100 / counts[i] + "% 100%" }}>
                <span style={{ width: i < chapter ? "100%" : i === chapter ? (index + Number(last || reduced)) / count * 100 + "%" : 0 }} />
                {i === chapter && !reduced && !last &&
                  <span key={index} className={styles.timer} style={{ width: 100 / count + "%" }}
                    onAnimationEnd={() => { if (playing) advance(); }} />}
              </span>
              {labels[i]}
            </button>
          ))}
        </nav>
        <div className={styles.tools} data-controls="">
          <span>AskCV<span className={styles.accent}>.</span></span>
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
        </div>
        <div className={styles.stage}>
          <div className={styles.meta}>
            <span>{sample ? "Sample report" : "Interview report"}</span>
            <span>Resume match {report.matchScore}/100</span>
          </div>
          <article className={styles.card} data-backward={backward}
            aria-live={playing ? "off" : "polite"} aria-atomic="true">
            {outgoing && slide(outgoing, true)}
            {slide({ chapter, index, answer }, false)}
          </article>
          <div className={styles.actions} data-controls="">
            <button aria-label="Previous item" onClick={previous} disabled={!chapter && !index}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
            </button>
            <h3>{sections[chapter]}</h3>
            {last ? <button className={styles.finish} onClick={onClose}>Done</button> :
              <button aria-label="Next item" onClick={advance}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
              </button>}
          </div>
        </div>
      </div>
    </dialog>, document.body,
  );
}
