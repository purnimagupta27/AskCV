import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gapNotice, type ReportContent } from "./report";
import styles from "./ReportStory.module.css";

const sections = ["Technical questions", "Behavioral questions", "Skill gaps", "Preparation plan"];
const labels = ["Technical", "Behavioral", "Skill gaps", "Prep plan"];

type Props = {
  report: ReportContent;
  sample?: boolean;
  start?: number;
  onClose: () => void;
};

export function ReportStory({ report, sample, start = 0, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [chapter, setChapter] = useState(start);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState(false);
  const [light, setLight] = useState(false);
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

  const { technicalQuestions, behavioralQuestions, skillGaps, preparationPlan, skillAnalysis } = report;
  const gaps = skillAnalysis === "unavailable" || skillAnalysis === "unspecified" ? [] : skillGaps;
  const chapters = [technicalQuestions, behavioralQuestions, gaps, preparationPlan];
  // Even an empty section has a page explaining why there are no items.
  const counts = chapters.map(items => Math.max(1, items.length));
  const count = counts[chapter];
  const question = [technicalQuestions, behavioralQuestions][chapter]?.[index];
  const gap = chapter === 2 ? gaps[index] : undefined;
  const notice = chapter === 2 ? gapNotice(skillAnalysis, gaps.length) : "";
  const day = chapter === 3 ? preparationPlan[index] : undefined;
  const last = chapter === sections.length - 1 && index === count - 1;
  const playing = !paused && !hidden && !reduced && !last;
  const title = question?.question ?? gap?.skill ?? day?.focus ?? sections[chapter];

  function goTo(section: number, item: number, automatic = false) {
    setChapter(section);
    setIndex(item);
    setAnswer(false);
    if (!automatic) setPaused(true);
  }

  function advance(automatic = false) {
    if (last) return;
    if (index + 1 < count) goTo(chapter, index + 1, automatic);
    else goTo(chapter + 1, 0, automatic);
  }

  function previous() {
    if (index > 0) goTo(chapter, index - 1);
    else if (chapter > 0) goTo(chapter - 1, counts[chapter - 1] - 1);
  }

  return createPortal(
    <dialog ref={dialog} className={styles.viewer} data-light={light} data-playing={playing}
      aria-label={sample ? "Sample interview report" : "Your interview report"}
      onCancel={event => { event.preventDefault(); onClose(); }}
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
              <span className={styles.track}>
                <span style={{ width: i < chapter ? "100%" : i === chapter ? (index + Number(last || reduced)) / count * 100 + "%" : 0 }} />
                {i === chapter && !reduced && !last &&
                  <span key={index} className={styles.timer} style={{ width: 100 / count + "%" }}
                    onAnimationEnd={() => { if (playing) advance(true); }} />}
              </span>
              {labels[i]}
            </button>
          ))}
        </nav>
        <div className={styles.tools}>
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
          <article className={styles.card} aria-live={playing ? "off" : "polite"} aria-atomic="true"
            onPointerDown={() => setPaused(true)} onFocus={() => setPaused(true)}>
            <div className={styles.dial} aria-hidden="true">
              <span>{String(day?.day ?? index + 1).padStart(2, "0")}<i /></span>
            </div>
            <div className={styles.content} key={chapter + "-" + index} tabIndex={0}
              onScroll={() => setPaused(true)}>
              <div className={styles.copy}>
                <p className={styles.counter}>{chapters[chapter].length
                  ? `${chapter < 2 ? "Question" : chapter === 2 ? "Skill" : "Day"} ${index + 1} of ${count}`
                  : "Summary"}</p>
                <h2>{title}</h2>
                {question && <>
                  <button className={styles.reveal} aria-expanded={answer} aria-controls="story-answer"
                    onClick={() => { setPaused(true); setAnswer(!answer); }}>
                    {answer ? "Hide answer" : "Show answer"} <span aria-hidden="true">{answer ? "−" : "+"}</span>
                  </button>
                  <div hidden={!answer} id="story-answer">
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
          </article>
          <div className={styles.actions}>
            <button aria-label="Previous item" onClick={previous} disabled={!chapter && !index}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
            </button>
            <h3>{sections[chapter]}</h3>
            {last ? <button className={styles.finish} onClick={onClose}>Done</button> :
              <button aria-label="Next item" onClick={() => advance()}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
              </button>}
          </div>
        </div>
      </div>
    </dialog>, document.body,
  );
}
