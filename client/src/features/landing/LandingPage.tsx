import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { authClient } from "../../lib/auth-client";
import { SignOutButton } from "../auth/components/SignOutButton";
import { useAppSelector } from "../../utils/auth-store";
import styles from "./LandingPage.module.css";

import { projects } from "./sampleProjects";

const chapters = ["Technical", "Behavioral", "Skill gaps", "Prep plan", "Job searches"];
const features = [
  { title: "Technical questions", detail: "Explain how you built a feature, what broke and how you checked your fix.", color: styles.mint, chapter: 0 },
  { title: "Behavioral questions", detail: "Use real decisions from the same project to talk about feedback and teamwork.", color: styles.black, chapter: 1 },
  { title: "Skill gaps & plan", detail: "Compare your project with the role and see what to practice next.", color: styles.lavender, chapter: 2 },
  { title: "Relevant jobs", detail: "Explore job searches that fit the skills you used and the work you want to do.", color: styles.lime, chapter: 4 },
];

const steps = [
  ["Upload your resume", "Choose a text-based PDF up to 5 MB. Include each project and what you contributed."],
  ["Describe your ideal job", "Paste a listing or describe the role, skills and responsibilities you want."],
  ["Practice for the role", "Get a resume match score and practice questions. Separate reports for each project and job links are coming next."],
];
const practiceQuestions = [
  {
    question: "Which project would you show us first, and why?",
    tip: "Pick a project that uses a skill from the job description. Explain who it helped, what you built yourself and how you knew it worked.",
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
  ["Will every project get its own report?", "That’s the plan. A resume with two projects will produce two reports, and three projects will produce three. Each will have five technical and five behavioral questions. Today, AskCV generates one combined report."],
  ["Are the job links live recommendations?", "The preview links open example searches on LinkedIn. Personalized links based on your resume and target role are still in development."],
  ["What kind of resume can I upload?", "Use a PDF up to 5 MB. Try selecting a line of text in the file. If you can't, export it from your document editor as a text-based PDF."],
  ["How much of the job description should I include?", "Include the role, responsibilities and required skills. If you have the job listing, paste those sections directly."],
  ["Do I need to write a self-description?", "It's optional. Use it to mention experience your resume leaves out, such as a project you're still building or a team you led."],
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

export default function LandingPage() {
  const { user, status } = useAppSelector((state) => state.auth);
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const disabled = busy || status === "loading";

  async function signIn() {
    if (disabled) return;
    setBusy(true);
    setFailed(false);
    if (params.has("error")) {
      const next = new URLSearchParams(params);
      next.delete("error");
      next.delete("error_description");
      setParams(next, { replace: true });
    }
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
      {busy ? "Opening Google…" : "Start Preparing"} <Arrow />
    </button>
  );
  const [project, setProject] = useState(projects[0]);
  const [chapter, setChapter] = useState(0);
  const topic = chapter === 0 ? project.technical : chapter === 1 ? project.behavioral : null;
  const last = chapter === chapters.length - 1;
  const story = useRef<HTMLDivElement>(null);

  function changeChapter(next: number) {
    setChapter(next);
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
              {busy ? "Opening Google…" : "Log in"}
            </button>
          )}
        </nav>
      </header>
      {!user && (failed || params.has("error")) && (
        <p role="alert" className={styles.loginError}>
          Google sign-in didn't finish. Please try again.
        </p>
      )}

      <main ref={main}>
        <section className={styles.hero}>
          <h1>Your resume. Your next role.<br />Your interview, reimagined.</h1>
          <p>Turn your resume and a job description into interview questions, sample answers and a daily practice plan.</p>
          <div className={styles.actions}>
            {start}
            <a className={styles.outline} href="#features">Explore Features</a>
          </div>
        </section>

        <section id="features" aria-labelledby="features-title">
          <h2 id="features-title">One project. One report.</h2>
          <p className={styles.intro}>Coming soon &middot; 10 interview questions for each project on your resume, plus links to relevant jobs.</p>
          <div className={styles.cards}>
            {features.map((feature, index) => (
              <a data-reveal="" key={feature.title} className={feature.color} href="#sample" onClick={() => setChapter(feature.chapter)}>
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
            <small>Fictional resume &middot; 2 projects</small>
            <h2 id="sample-title">Frontend developer intern</h2>
            <div className={styles.options} role="group" aria-label="Sample resume projects">
              {projects.map(item => (
                <button key={item.name} aria-pressed={item === project} onClick={() => {
                  setProject(item);
                  setChapter(0);
                }}>{item.name}</button>
              ))}
            </div>
            <p><b>Sample job description</b><br />Build React interfaces, integrate APIs and test accessible forms and error states.</p>
            <p><b>From the resume</b><br />{project.summary}</p>
            <p>Sample resume match <strong>82 / 100</strong></p>
            <meter data-reveal="" min="0" max="100" value="82" aria-label="Sample resume match" />
          </div>
          <div className={styles.story} ref={story} tabIndex={-1} aria-label="Sample project report" role="region">
            <div className={styles.progress} aria-hidden="true">
              {chapters.map((name, i) => <span key={name} data-active={i <= chapter} />)}
            </div>
            <div className={styles.chapters} role="group" aria-label="Report chapters">
              {chapters.map((name, i) => (
                <button key={name} aria-pressed={chapter === i} onClick={() => setChapter(i)}>{name}</button>
              ))}
            </div>
            <article>
              <div key={project.name + chapter}>
                <small aria-live="polite">{project.name} &middot; {chapter + 1} / {chapters.length} &middot; {chapters[chapter]}</small>
                {topic && (
                  <>
                    <h3>{chapters[chapter]} questions</h3>
                    <p>Try answering aloud, then compare your approach with the sample.</p>
                    {topic.map(({ prompt, tests, answer }, index) => (
                      <details key={prompt} open={index === 0} className={styles.lesson}>
                        <summary>
                          <span>{String(index + 1 + chapter * topic.length).padStart(2, "0")}</span>
                          {prompt}
                        </summary>
                        <p><strong>What it tests</strong>{tests}</p>
                        <p><strong>Sample answer</strong>{answer}</p>
                      </details>
                    ))}
                  </>
                )}
                {chapter === 2 && (
                  <>
                    <h3>Skills to demonstrate</h3>
                    <p>These are gaps in the sample resume. If you already have the skill, add a specific example of how you used it.</p>
                    {project.gaps.map(gap => (
                      <div className={styles.gap} key={gap.skill}>
                        <h4><span data-priority={gap.priority}>{gap.priority} priority</span>{gap.skill}</h4>
                        <p>{gap.evidence}</p>
                        <p><strong>Try this</strong>{gap.task}</p>
                        <p><strong>Success check</strong>{gap.check}</p>
                      </div>
                    ))}
                  </>
                )}
                {chapter === 3 && (
                  <>
                    <h3>Your {project.gaps.length}-day practice plan</h3>
                    <p>Spend 30 minutes a day on the {project.name.toLowerCase()}. Finish each session by explaining your change aloud.</p>
                    {project.gaps.map((gap, day) => (
                      <div key={gap.skill} className={styles.gap}>
                        <h4>Day {day + 1} &middot; {gap.skill}</h4>
                        <p>{gap.task}</p>
                        <details>
                          <summary>Check your work</summary>
                          <p>{gap.check}</p>
                        </details>
                      </div>
                    ))}
                  </>
                )}
                {last && (
                  <>
                    <h3>Where could you use these skills?</h3>
                    <p>Explore example searches on LinkedIn. Personalized job links are coming soon.</p>
                    {project.roles.map(role => (
                      <a key={role} href={`https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(role)}`}
                        target="_blank" rel="noopener noreferrer">{role} <span aria-hidden="true">↗</span></a>
                    ))}
                  </>
                )}
              </div>
            </article>
            <div className={styles.controls}>
              <button disabled={chapter === 0} onClick={() => changeChapter(chapter - 1)}>Back</button>
              <button onClick={() => changeChapter(last ? 0 : chapter + 1)}>
                {last ? "Start over" : chapters[chapter + 1]} <Arrow />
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
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section data-reveal="" className={styles.closing} aria-labelledby="closing-title">
          <div>
            <h2 id="closing-title">Ready to practice for your next interview?</h2>
            <p>Upload your resume and describe your target role to get your interview questions.</p>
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
