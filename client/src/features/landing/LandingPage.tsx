import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router";
import { authClient } from "../../lib/auth-client";
import { ErrorDialog } from "../../components/ErrorDialog";
import { ThemeToggle } from "../../components/ThemeToggle";
import { ProfileMenu } from "../auth/components/ProfileMenu";
import { useAppSelector } from "../../utils/auth-store";
import styles from "./LandingPage.module.css";

import { ReportWorkspace, type SectionId } from "../interview/ReportWorkspace";
import { sampleJob, sampleReport, sampleResume } from "./sampleReport";

const sampleReportData = { ...sampleReport, targetRole: "Frontend developer intern" };
const featureSections: SectionId[] = ["technical", "behavioral", "skill-gaps", "plan"];
const features = [
  { label: "Technical", title: "Technical questions", detail: "Explain how you built a feature, what broke and how you checked your fix.", color: styles.lavender },
  { label: "Behavioral", title: "Behavioral questions", detail: "Use real decisions from your experience to talk about feedback and teamwork.", color: styles.lime },
  { label: "Skill gaps", title: "Skill gap analysis", detail: "Find the skills the job calls for that your resume doesn't mention.", color: styles.mint },
  { label: "Prep plan", title: "Daily prep plan", detail: "Turn those gaps into daily practice with a clear way to check your work.", color: styles.black },
];

const steps = [
  ["Connect your API key", "Create an API key with your AI provider and paste it once in Settings. AskCV encrypts it and never displays it again."],
  ["Upload your resume & role", "Upload a text-based PDF of your resume and paste the responsibilities, skills and qualifications from the job posting."],
  ["Practice with a plan", "Get tailored technical and behavioral questions, a match score, missing skills and a daily prep plan—then save the report to revisit anytime."],
];

const reasons = [
  {
    icon: "M9 12l2 2 4-4M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9Z",
    title: "Built from your actual resume",
    detail: "Questions come from the projects and skills you really listed—not generic textbook lists or random trivia.",
  },
  {
    icon: "M5 20v-5m7 5V9m7 11V4",
    title: "Spot real skill gaps first",
    detail: "Compares your resume directly against the target job description so you spend time on what's actually missing.",
  },
  {
    icon: "M4 5h16v16H4zM8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4",
    title: "Structured prep plan",
    detail: "Turns vague prep into daily, focused practice tasks with clear checks so you know when you're ready.",
  },
  {
    icon: "M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z",
    title: "Saved & organized workspace",
    detail: "Save reports per target role, search and sort them anytime, and reopen your full breakdown before each interview.",
  },
  {
    icon: "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1Z",
    title: "Works for any profession",
    detail: "Tailored for internships, software roles, data, product, business, and career switches using your own documents.",
  },
];

const keyPoints = [
  ["Encrypted & private", "Your key is checked once, stored encrypted, and never shown back on screen."],
  ["No AskCV subscription", "Use a free-tier key where available. Any usage limits or billing stay directly on your provider account."],
  ["Zero shared rate limits", "Requests run under your own key, so other users never slow down your report generation."],
];
// const practiceQuestions = [
//   {
//     question: "How did you use a skill listed on your resume?",
//     tip: "Pick a specific project or task from your resume. Explain who needed your help, what you did and how you knew it worked.",
//   },
//   {
//     question: "Tell me about a bug that was hard to track down.",
//     tip: "Start with what the user saw. Walk through one explanation you ruled out, the real cause and the test you added to catch it next time.",
//   },
//   {
//     question: "How did you decide what to cut when time was tight?",
//     tip: "Name the deadline and the two features competing for your time. Explain which one mattered more to users and what you shipped.",
//   },
// ];

const faqs = [
  ["Why do I need my own API key?", "AskCV connects directly to your chosen AI provider using your key so there is no platform subscription or shared rate limit. Add a key once in Settings, and AskCV stores an encrypted copy that is never shown again. Your provider receives your resume and job description when generating a report."],
  ["Can I save my reports?", "Yes. Save any generated report to My Reports with a custom title and target role. You can search, sort, rename, remove, and reopen your saved reports anytime before an interview."],
  ["What does my report include?", "Your resume is the sole source for technical and behavioral questions with sample answers. AskCV compares it with the job posting to calculate a match score, identify missing skills and build a focused preparation plan."],
  ["What kind of resume can I upload?", "Use a text-based PDF. Try selecting a line of text in the file. If you can't, export it from your document editor as a text-based PDF."],
  ["How much of the job description should I include?", "Paste the full posting or just the responsibilities, required skills and preferred qualifications. The company name is optional."],
  ["Does AskCV support other professions?", "Yes. Your resume and job posting should relate to the same target profession. Relevant projects and coursework can support a career switch."],
  ["What does the match score mean?", "It estimates how closely your resume matches the job description on a scale of 0 to 100. Use the skill gaps to decide what to practice. The score can't predict a hiring decision."],
];

// function Practice() {
//   const [index, setIndex] = useState(0);
//   const [showTip, setShowTip] = useState(false);
//   const current = practiceQuestions[index];

//   return (
//     <section id="practice" className={styles.split} aria-labelledby="practice-title">
//       <div>
//         <h2 id="practice-title">Try a practice question.</h2>
//         <p>Answer out loud, then reveal a tip to sharpen your response. No sign-in needed.</p>
//       </div>
//       <div className={styles.practiceCard}>
//         <div aria-live="polite" aria-atomic="true">
//           <small>Question {index + 1} of {practiceQuestions.length}</small>
//           <h3 key={index}>{current.question}</h3>
//           <p id="practice-tip" hidden={!showTip}>{current.tip}</p>
//         </div>
//         <div className={styles.controls}>
//           <button aria-expanded={showTip} aria-controls="practice-tip" onClick={() => setShowTip(!showTip)}>
//             {showTip ? "Hide tip" : "Show tip"}
//           </button>
//           <button onClick={() => {
//             setShowTip(false);
//             setIndex((index + 1) % practiceQuestions.length);
//           }}>
//             {index === practiceQuestions.length - 1 ? "Start over" : "Next question"} <Arrow />
//           </button>
//         </div>
//       </div>
//     </section>
//   );
// }

function Arrow() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
      <path d="M4 12h16m-7-7 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Wordmark({ signedIn }: { signedIn: boolean }) {
  return (
    <div className={styles.identity}>
      {signedIn ? <Link to="/interview">AskCV.</Link> : <a href="#top">AskCV.</a>}
    </div>
  );
}

function SampleReportModal({ start, onClose }: { start: SectionId; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.sampleModal}
      aria-label="Sample interview report"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <ReportWorkspace
        report={sampleReportData}
        sample
        initialSection={start}
        backLabel="Close"
        onClose={onClose}
      />
    </dialog>,
    document.body,
  );
}

export default function LandingPage() {
  const { user, status } = useAppSelector((state) => state.auth);
  const [params, setParams] = useSearchParams();
  type SignInSource = "header" | "hero" | "closing" | "byok";
  const [activeSignIn, setActiveSignIn] = useState<SignInSource | null>(null);
  const signInFlight = useRef(false);
  const lastSignIn = useRef<SignInSource>("header");
  const [failed, setFailed] = useState(false);
  const disabled = activeSignIn !== null || status === "loading";

  function clearLoginError() {
    setFailed(false);
    if (params.has("error")) {
      const next = new URLSearchParams(params);
      next.delete("error");
      next.delete("error_description");
      setParams(next, { replace: true });
    }
  }

  async function signIn(source: SignInSource = lastSignIn.current) {
    if (signInFlight.current || status === "loading") return;
    signInFlight.current = true;
    lastSignIn.current = source;
    setActiveSignIn(source);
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
    signInFlight.current = false;
    setActiveSignIn(null);
  }

  const start = user ? (
    <Link className={styles.primary} to="/interview">Start Preparing <Arrow /></Link>
  ) : (
    <button className={styles.primary} disabled={status === "loading" || activeSignIn === "hero"} aria-busy={activeSignIn === "hero"} onClick={() => void signIn("hero")}>
      {activeSignIn === "hero" ? "Opening Google" : "Start Preparing"} <Arrow />
    </button>
  );
  const closingCta = user ? (
    <Link className={styles.primary} to="/interview">Create my interview plan <Arrow /></Link>
  ) : (
    <button className={styles.primary} disabled={status === "loading" || activeSignIn === "closing"} aria-busy={activeSignIn === "closing"} onClick={() => void signIn("closing")}>
      {activeSignIn === "closing" ? "Opening Google" : "Create my interview plan"} <Arrow />
    </button>
  );
  const [fullScreenSection, setFullScreenSection] = useState<SectionId | null>(null);
  const [sampleSection, setSampleSection] = useState<SectionId>("overview");

  function openReport(section: SectionId) {
    setFullScreenSection(section);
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
        <Wordmark signedIn={!!user} />
        <nav aria-label="Main">
          <ThemeToggle />
          {user ? <ProfileMenu key={user.id} user={user} /> : (
            <button className={styles.primary} disabled={status === "loading" || activeSignIn === "header"} aria-busy={activeSignIn === "header"} onClick={() => void signIn("header")}>
              {activeSignIn === "header" ? "Opening Google" : "Log in"}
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

      {fullScreenSection !== null && (
        <SampleReportModal start={fullScreenSection} onClose={() => setFullScreenSection(null)} />
      )}
      <main ref={main}>
        <section className={styles.hero}>
          <h1>Your resume. Your next role.<br />Your interview, reimagined.</h1>
          <p>Practice questions based on your resume. Spot skill gaps, plan your prep, and save reports for every role.</p>
          <div className={styles.actions}>
            {start}
            <a
              className={styles.outline}
              href="#sample"
              onClick={() => setSampleSection("overview")}
            >
              View sample report
            </a>
          </div>
        </section>

        <section id="features" aria-labelledby="features-title">
          <h2 id="features-title">One report for your target role.</h2>
          <p className={styles.intro}>Compare your resume with the job description, follow a focused prep plan and practice technical and behavioral questions.</p>
          <div className={styles.cards}>
            {features.map((feature, index) => (
              <a
                data-reveal=""
                key={feature.title}
                className={feature.color}
                href="#sample-pages"
                onClick={() => setSampleSection(featureSections[index])}
              >
                <small>0{index + 1}</small>
                <h3>{feature.title}</h3>
                <p>{feature.detail}</p>
                <div>View example <Arrow /></div>
              </a>
            ))}
          </div>
        </section>

        <section id="why" className={styles.why} aria-labelledby="why-title">
          <div className={styles.whyHeader}>
            <small className={styles.sectionEyebrow}>Why AskCV</small>
            <h2 id="why-title">Built for focused prep, not guesswork.</h2>
            <p className={styles.intro}>Instead of pasting your resume into a blank chat every time, AskCV turns it into a structured, reusable interview report.</p>
          </div>
          <div className={styles.whyGrid}>
            {reasons.map(({ icon, title, detail }) => (
              <article data-reveal="" key={title} className={styles.whyCard}>
                <span className={styles.whyIcon} aria-hidden="true">
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d={icon} />
                  </svg>
                </span>
                <h3>{title}</h3>
                <p>{detail}</p>
              </article>
            ))}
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

        <section id="api-key" data-reveal="" className={styles.byok} aria-labelledby="byok-title">
          <div className={styles.byokCopy}>
            <span className={styles.byokBadge}>Bring your own API key</span>
            <h2 id="byok-title">Run AskCV with your own API key.</h2>
            <p>There&apos;s no AskCV fee or shared queue. Add an API key from a supported AI provider in Settings and generate reports directly with your own account.</p>
            <div className={styles.byokActions}>
              {user ? (
                <Link className={styles.byokPrimary} to="/me">Add key in Settings <Arrow /></Link>
              ) : (
                <button type="button" className={styles.byokPrimary} disabled={status === "loading" || activeSignIn === "byok"} aria-busy={activeSignIn === "byok"} onClick={() => void signIn("byok")}>
                  {activeSignIn === "byok" ? "Opening Google" : "Get started"} <Arrow />
                </button>
              )}
            </div>
          </div>
          <ul className={styles.byokList} aria-label="API key benefits">
            {keyPoints.map(([title, detail]) => (
              <li key={title}>
                <span className={styles.byokCheck} aria-hidden="true">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section id="sample" className={styles.sampleShowcase} tabIndex={-1} aria-labelledby="sample-title">
          <div className={styles.sampleHeader}>
            <small>Sample interview report</small>
            <h2 id="sample-title">See what your report looks like.</h2>
            <p className={styles.intro}>Explore an interactive report built from a sample student resume and frontend internship posting.</p>
            <div className={styles.sampleInputs}>
              <div>
                <b>Sample resume</b>
                <p>{sampleResume}</p>
              </div>
              <div>
                <b>Job description</b>
                <p>{sampleJob}</p>
              </div>
            </div>
          </div>
          <div id="sample-pages" className={styles.sampleFrame} aria-label="Interactive sample report" role="region">
            <ReportWorkspace
              report={sampleReportData}
              embedded
              sample
              section={sampleSection}
              onSectionChange={setSampleSection}
              onExpand={() => openReport(sampleSection)}
            />
          </div>
        </section>

        {/* <Practice /> */}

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
          <h2 id="closing-title">Your next interview shouldn't be a guessing game.</h2>
          <p>Know what to practise, which skills to improve, and how to talk about your experience.</p>
          {closingCta}
        </section>
      </main>
      <footer className={styles.bar}>
        <Wordmark signedIn={!!user} />
        <nav aria-label="Footer">
          <a href="#features">Features</a>
          <a href="#why">Why AskCV</a>
          <a href="#api-key">API key</a>
          <a href="#sample">Sample report</a>
          <a href="#how">How it works</a>
          <a href="#top">Back to top</a>
          <span>&copy; {new Date().getFullYear()} AskCV</span>
        </nav>
      </footer>
    </div>
  );
}
