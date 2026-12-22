import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { authClient } from "../../lib/auth-client";
import { ErrorDialog } from "../../components/ErrorDialog";
import { SignOutButton } from "../auth/components/SignOutButton";
import { useAppSelector } from "../../utils/auth-store";
import styles from "./LandingPage.module.css";

import { ReportStory } from "../interview/ReportStory";
import { sampleJob, sampleReport, sampleResume } from "./sampleReport";

const { matchScore, technicalQuestions, behavioralQuestions, skillGaps, preparationPlan } = sampleReport;
const features = [
  { label: "Technical", title: "Technical questions", detail: "Explain how you built a feature, what broke and how you checked your fix.", color: styles.lavender, questions: technicalQuestions },
  { label: "Behavioral", title: "Behavioral questions", detail: "Use real decisions from your experience to talk about feedback and teamwork.", color: styles.lime, questions: behavioralQuestions },
  { label: "Skill gaps", title: "Skill gap analysis", detail: "Find the skills the job calls for that your resume doesn't mention.", color: styles.mint },
  { label: "Prep plan", title: "Daily prep plan", detail: "Turn those gaps into seven days of practice with a way to check your work.", color: styles.black },
];

const steps = [
  ["Upload your resume", "Choose a text-based PDF up to 5 MB that describes your skills and experience."],
  ["Paste the job posting", "Copy the responsibilities, required skills and preferred qualifications from any company's listing."],
  ["Practice for the role", "Get a resume match score, missing skills and practice questions. Follow a plan tailored to those gaps."],
];
const practiceQuestions = [
  {
    question: "How did you use a skill listed on your resume?",
    tip: "Pick a specific project or task from your resume. Explain who needed your help, what you did and how you knew it worked.",
  },
  {
    question: "Tell me about a bug that was hard to track down.",
    tip: "Start with what the user saw. Walk through one explanation you ruled out, the real cause and the test you added to catch it next time.",
  },
  {
    question: "How did you decide what to cut when time was tight?",
    tip: "Name the deadline and the two features competing for your time. Explain which one mattered more to users and what you shipped.",
  },
];

const faqs = [
  ["What does my report include?", "Your resume is the sole source for 10 technical and 10 behavioral questions with sample answers. AskCV compares it with the job posting to calculate a match score, identify missing skills and build a seven-day plan."],
  ["What kind of resume can I upload?", "Use a PDF up to 5 MB. Try selecting a line of text in the file. If you can't, export it from your document editor as a text-based PDF."],
  ["How much of the job description should I include?", "Paste the full posting or just the responsibilities, required skills and preferred qualifications. The company name is optional."],
  ["Does AskCV support other professions?", "Yes. Your resume and job posting should relate to the same target profession. Relevant projects and coursework can support a career switch."],
  ["What does the match score mean?", "It estimates how closely your resume matches the job description on a scale of 0 to 100. Use the skill gaps to decide what to practice. The score can't predict a hiring decision."],
];

function Practice() {
  const [index, setIndex] = useState(0);
  const [showTip, setShowTip] = useState(false);
  const current = practiceQuestions[index];

  return (
    <section id="practice" className={styles.split} aria-labelledby="practice-title">
      <div>
        <h2 id="practice-title">Try a practice question.</h2>
        <p>Answer out loud, then reveal a tip to sharpen your response. No sign-in needed.</p>
      </div>
      <div className={styles.practiceCard}>
        <div aria-live="polite" aria-atomic="true">
          <small>Question {index + 1} of {practiceQuestions.length}</small>
          <h3 key={index}>{current.question}</h3>
          <p id="practice-tip" hidden={!showTip}>{current.tip}</p>
        </div>
        <div className={styles.controls}>
          <button aria-expanded={showTip} aria-controls="practice-tip" onClick={() => setShowTip(!showTip)}>
            {showTip ? "Hide tip" : "Show tip"}
          </button>
          <button onClick={() => {
            setShowTip(false);
            setIndex((index + 1) % practiceQuestions.length);
          }}>
            {index === practiceQuestions.length - 1 ? "Start over" : "Next question"} <Arrow />
          </button>
        </div>
      </div>
    </section>
  );
}

function Arrow() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
      <path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Wordmark() {
  return (
    <div className={styles.identity}>
      <a href="#top">AskCV.</a>
    </div>
  );
}

function useSamplePlayback() {
  const story = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [reduced, setReduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);

  useEffect(() => {
    const preview = story.current;
    if (!preview || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.intersectionRatio >= 0.5);
    }, { threshold: 0.5 });
    observer.observe(preview);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReduced(motion.matches);
    const updateVisibility = () => setHidden(document.hidden);
    motion.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      observer.disconnect();
      motion.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  return {
    story, paused, setPaused,
    enabled: !reduced && "IntersectionObserver" in window,
    playing: visible && !hidden && !paused && !reduced,
  };
}

export default function LandingPage() {
  const { user, status } = useAppSelector((state) => state.auth);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const disabled = busy || status === "loading";

  function clearLoginError() {
    setFailed(false);
    if (params.has("error")) {
      const next = new URLSearchParams(params);
      next.delete("error");
      next.delete("error_description");
      setParams(next, { replace: true });
    }
  }

  async function signIn() {
    if (disabled) return;
    setBusy(true);
    clearLoginError();
    try {
      const { data, error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: `${window.location.origin}/interview`,
        errorCallbackURL: `${window.location.origin}/`,
        disableRedirect: true,
      });
      if (!error && data?.url) {
        window.location.assign(data.url);
        return;
      }
    } catch {
      // Keep visitors on the landing page so they can retry.
    }
    setFailed(true);
    setBusy(false);
  }

  const start = user ? (
    <Link className={styles.primary} to="/interview">Start Preparing <Arrow /></Link>
  ) : (
    <button className={styles.primary} disabled={disabled} onClick={signIn}>
      {busy ? "Opening Google." : "Start Preparing"} <Arrow />
    </button>
  );
  const [fullScreen, setFullScreen] = useState<number | null>(null);
  const [chapter, setChapter] = useState(0);
  const current = features[chapter];
  const last = chapter === features.length - 1;
  const { story, paused, setPaused, enabled, playing } = useSamplePlayback();

  function openReport(section: number) {
    setPaused(true);
    setFullScreen(section);
  }

  function selectChapter(next: number) {
    setPaused(true);
    setChapter(next);
  }

  function changeChapter(next: number) {
    selectChapter(next);
    story.current?.focus({ preventScroll: true });
    story.current?.scrollIntoView({ block: "start" });
  }
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!main.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-revealed", "");
        observer.unobserve(entry.target);
      }
    });
    main.current.querySelectorAll("[data-reveal]").forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return (
    <div className={styles.page} id="top">
      <title>AskCV | Personalized interview preparation</title>
      <header className={styles.bar}>
        <Wordmark />
        <nav aria-label="Main">
          {user ? <SignOutButton className={styles.outline} /> : (
            <button className={styles.primary} disabled={disabled} onClick={signIn}>
              {busy ? "Opening Google." : "Log in"}
            </button>
          )}
        </nav>
      </header>
      {!user && (failed || params.has("error")) && (
        <ErrorDialog title="Google sign-in didn't finish"
          messages={["Try signing in again to continue to AskCV."]}
          onDismiss={clearLoginError}
          retry={disabled ? undefined : { label: "Try again", run: signIn }} />
      )}

      {fullScreen !== null && (
        <ReportStory report={sampleReport} sample start={fullScreen} onClose={() => setFullScreen(null)} />
      )}
      <main ref={main}>
        <section className={styles.hero}>
          <h1>Your resume. Your next role.<br />Your interview, reimagined.</h1>
          <p>Practice questions based on your resume. Use the job description to spot skill gaps and plan your week.</p>
          <div className={styles.actions}>
            {start}
            <button className={styles.outline} onClick={() => openReport(0)}>View sample report</button>
          </div>
        </section>

        <section id="features" aria-labelledby="features-title">
          <h2 id="features-title">One report for your target role.</h2>
          <p className={styles.intro}>Compare your resume with the job description, follow a seven-day plan and practice 10 technical and 10 behavioral questions.</p>
          <div className={styles.cards}>
            {features.map((feature, index) => (
              <a data-reveal="" key={feature.title} className={feature.color} href="#sample-pages" onClick={() => setChapter(index)}>
                <small>0{index + 1}</small>
                <h3>{feature.title}</h3>
                <p>{feature.detail}</p>
                <div>View example <Arrow /></div>
              </a>
            ))}
          </div>
        </section>

        <section id="sample" className={styles.sample} tabIndex={-1} aria-labelledby="sample-title">
          <div>
            <small>Sample interview report</small>
            <h2 id="sample-title">Frontend developer intern</h2>
            <div className={styles.score}>
              <label htmlFor="sample-score">Resume match <strong>{matchScore} / 100</strong></label>
              <meter id="sample-score" data-reveal="" min="0" max="100" value={matchScore} />
            </div>
            <p><b>Sample resume</b><br />{sampleResume}</p>
            <p><b>Job description</b><br />{sampleJob}</p>
          </div>
          <div id="sample-pages" className={styles.story} ref={story} tabIndex={-1} aria-label="Sample report section" role="region"
            data-playing={playing}>
            <div className={styles.playback}>
              <button className={styles.expand} onClick={() => openReport(chapter)} aria-label="View sample full screen">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6" />
                </svg>
                Full screen
              </button>
              <div className={styles.progress} aria-hidden="true">
                {features.map(({ label }, i) => (
                  <span key={label} data-complete={i < chapter || (!enabled && i === chapter)}>
                    {enabled && i === chapter && (
                      <span className={styles.timer} onAnimationEnd={() => {
                        if (playing) setChapter((chapter + 1) % features.length);
                      }} />
                    )}
                  </span>
                ))}
              </div>
              {enabled && (
                <button type="button" className={styles.toggle} onClick={() => setPaused(!paused)}
                  aria-label={paused ? "Play sample report" : "Pause sample report"}>
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={paused ? "M6 4 20 12 6 20Z" : "M8 5v14M16 5v14"} />
                  </svg>
                </button>
              )}
            </div>
            <div className={styles.chapters} role="group" aria-label="Report chapters" onFocus={() => setPaused(true)}>
              {features.map(({ label }, i) => (
                <button key={label} aria-pressed={chapter === i} onClick={() => selectChapter(i)}>{label}</button>
              ))}
            </div>
            <article key={chapter} aria-labelledby="sample-heading" tabIndex={0}
              onFocus={event => {
                if (event.target !== event.currentTarget || event.currentTarget.matches(":focus-visible")) setPaused(true);
              }}
              onClick={event => {
                if (!(event.target instanceof Element) || event.target.closest("details")) return;
                if (event.detail === 0 || window.getSelection()?.isCollapsed === false) return;
                const { left, width } = event.currentTarget.getBoundingClientRect();
                if (event.clientX < left + width / 2) setChapter(Math.max(0, chapter - 1));
                else setChapter((chapter + 1) % features.length);
              }}
              onScroll={() => setPaused(true)}>
              <div>
                {current.questions && (
                  <>
                    <h3 id="sample-heading">{current.questions.length} {current.label.toLowerCase()} questions</h3>
                    <p>Try answering aloud, then compare your approach with the sample.</p>
                    {current.questions.map(({ question, intention, answer }, index) => (
                      <details name="sample-questions" key={question} open={index === 0} className={styles.lesson}>
                        <summary>
                          <span>{String(index + 1).padStart(2, "0")}</span>
                          {question}
                        </summary>
                        <p><strong>What it tests</strong>{intention}</p>
                        <p><strong>Sample answer</strong>{answer}</p>
                      </details>
                    ))}
                  </>
                )}
                {chapter === 2 && (
                  <>
                    <h3 id="sample-heading">{skillGaps.length} skills missing from the resume</h3>
                    {skillGaps.map(({ skill, reason }) => (
                      <p key={skill} className={styles.gap}><strong>{skill}</strong>{reason}</p>
                    ))}
                  </>
                )}
                {chapter === 3 && (
                  <>
                    <h3 id="sample-heading">{preparationPlan.length}-day preparation plan</h3>
                    <p>Use the task planner to practice testing, accessibility and TypeScript.</p>
                    {preparationPlan.map(({ day, focus, tasks }) => (
                      <details key={day} name="sample-days" open={day === 1} className={styles.lesson}>
                        <summary><span>Day {day}</span>{focus}</summary>
                        <ul>{tasks.map(task => <li key={task}>{task}</li>)}</ul>
                      </details>
                    ))}
                  </>
                )}
              </div>
            </article>
            <div className={styles.controls} onFocus={() => setPaused(true)}>
              <button disabled={chapter === 0} onClick={() => changeChapter(chapter - 1)}>Back</button>
              <button onClick={() => changeChapter(last ? 0 : chapter + 1)}>
                {last ? "Start over" : features[chapter + 1].label} <Arrow />
              </button>
            </div>
          </div>
        </section>
        <section id="how" className={styles.how}>
          <h2>How it works</h2>
          <ol>
            {steps.map(([title, detail], index) => (
              <li data-reveal="" key={title}>
                <span aria-hidden="true">0{index + 1}</span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <Practice />

        <section id="faq" className={styles.split} aria-labelledby="faq-title">
          <h2 id="faq-title">Before you start.</h2>
          <div className={styles.faq}>
            {faqs.map(([question, answer]) => (
              <details name="landing-faq" key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section data-reveal="" className={styles.closing} aria-labelledby="closing-title">
          <div>
            <h2 id="closing-title">Ready to practice for your next interview?</h2>
            <p>Upload your resume and paste a company's job posting to get your interview questions.</p>
          </div>
          {start}
        </section>
      </main>
      <footer className={styles.bar}>
        <Wordmark />
        <nav aria-label="Footer">
          <a href="#features">Features</a>
          <a href="#sample">Sample report</a>
          <a href="#how">How it works</a>
          <a href="#top">Back to top</a>
          <span>&copy; {new Date().getFullYear()} AskCV</span>
        </nav>
      </footer>
    </div>
  );
}
