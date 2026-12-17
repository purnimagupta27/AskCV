import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { authClient } from "../../lib/auth-client";
import { SignOutButton } from "../auth/components/SignOutButton";
import { useAppSelector } from "../../utils/auth-store";
import styles from "./LandingPage.module.css";

const features = [
  {
    category: "Technical",
    title: "Technical questions",
    detail: "Practice questions about your projects with suggested answers.",
    color: styles.mint,
    example: "How did you keep your image feed fast?",
    notes: [
      ["What it tests", "Can you explain how you measured and improved performance?"],
      ["Suggested answer", "I checked the network panel and saw that the feed loaded every image at once. I added pagination and lazy loading. Then I compared the initial download size before and after the change."],
    ],
  },
  {
    category: "Behavioral",
    title: "Behavioral questions",
    detail: "Learn what interviewers are looking for when they ask about your experience.",
    color: styles.black,
    example: "Tell me about a time feedback changed your design.",
    notes: [
      ["What it tests", "How you listen to users and respond to feedback."],
      ["Suggested answer", "A classmate couldn't tell whether a photo had been saved. I changed the icon state and added a confirmation message. When we tried the flow again, she could tell immediately."],
    ],
  },
  {
    category: "Skill gaps",
    title: "Skill gap analysis",
    detail: "See which skills the job calls for and which gaps matter most.",
    color: styles.lavender,
    example: "Which skills need more practice?",
    notes: [
      ["High priority", "Component testing. The role requires React Testing Library, but the resume lists only manual testing."],
      ["Medium priority", "Accessibility. The role mentions keyboard navigation, which the project descriptions don't cover."],
    ],
  },
  {
    category: "Plan",
    title: "Daily prep plan",
    detail: "Get a focused set of practice tasks for each day.",
    color: styles.lime,
    example: "Start with the save button.",
    notes: [
      ["Day 1", "Write a component test that clicks Save and checks for confirmation. Test what happens when the request fails."],
      ["Day 2", "Use the button with a keyboard. Check that focus stays visible and a screen reader announces the saved state."],
    ],
  },
];

const steps = [
  ["Upload your resume", "Choose a PDF up to 5 MB with selectable text."],
  ["Add the job description", "Paste the role requirements. You can also tell AskCV more about yourself."],
  ["Open your report", "Check your match score, rehearse answers and follow your daily plan."],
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
  const [selected, select] = useState(features[0]);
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
          <h2 id="features-title">Inside your interview report.</h2>
          <div className={styles.cards}>
            {features.map((feature, index) => (
              <a data-reveal="" key={feature.category} className={feature.color} href="#sample" onClick={() => select(feature)}>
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
            <small>Sample report</small>
            <h2 id="sample-title">Frontend developer intern</h2>
            <p>Resume match <strong>82 / 100</strong></p>
            <meter data-reveal="" min="0" max="100" value="82" aria-label="Sample resume match" />
          </div>
          <div>
            <div className={styles.options} role="group" aria-label="Report examples">
              {features.map(feature => (
                <button key={feature.category} className={selected === feature ? feature.color : undefined}
                  aria-pressed={selected === feature} onClick={() => select(feature)}>
                  {feature.category}
                </button>
              ))}
            </div>
            <article aria-live="polite" aria-atomic="true">
              <h3 key={selected.category}>{selected.example}</h3>
              {selected.notes.map(([label, text]) => (
                <p key={label}><strong>{label}</strong>{text}</p>
              ))}
            </article>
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
            <p>Bring your resume and a job description. Get questions tailored to the role.</p>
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
