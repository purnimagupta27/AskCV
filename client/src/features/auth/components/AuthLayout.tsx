import type { ReactNode } from "react";

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout">
      <section className="story-panel" aria-labelledby="story-title">
        <a className="brand" href="/auth" aria-label="AskCV home">
          <span className="brand-symbol" aria-hidden="true">
            a<span>↗</span>
          </span>
          AskCV<span className="brand-period">.</span>
        </a>

        <div className="story-content">
          <p className="eyebrow">
            <span /> A LITTLE PRACTICE. A BIG NEXT STEP.
          </p>
          <h1 id="story-title">
            Your story.
            <br />A stronger <br />
            <em>first impression.</em>
          </h1>
          <p className="story-description">
            Turn the experience on your resume into answers
            <br className="desktop-break" /> that sound like you. Just a little
            more prepared.
          </p>

          <div
            className="practice-preview"
            aria-label="Example of a resume-based interview question"
          >
            <div className="resume-preview">
              <div className="resume-heading">
                <svg
                  width="19"
                  height="22"
                  viewBox="0 0 19 22"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M4 1h7l7 7v11a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V4a3 3 0 0 1 3-3Z"
                    stroke="currentColor"
                  />
                  <path d="M11 1v7h7M5 12h9M5 16h6" stroke="currentColor" />
                </svg>
                <span>YOUR RESUME</span>
                <span className="resume-tag">The starting point</span>
              </div>
              <div className="resume-lines" aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
            </div>
            <div className="question-preview">
              <div className="question-label">
                <span className="sparkle" aria-hidden="true">
                  ✳
                </span>{" "}
                A QUESTION, JUST FOR YOU{" "}
                <span className="example-tag">PREVIEW</span>
              </div>
              <p>
                “Walk me through a project
                <br />
                you’re proud of building.”
              </p>
              <div className="question-bottom">
                <span className="waveform" aria-hidden="true">
                  {[8, 15, 22, 12, 26, 17, 9, 19, 12].map((height, i) => (
                    <i key={i} style={{ height }} />
                  ))}
                </span>
                <span>Your experience. Your words.</span>
              </div>
            </div>
          </div>
        </div>

        <footer className="story-footer">
          <span>PREPARE WITH PURPOSE.</span>
          <span>
            SHOW UP AS YOURSELF. <span aria-hidden="true">↗</span>
          </span>
        </footer>
      </section>

      <section className="signin-panel" aria-label="Your AskCV account">
        <div className="panel-top">
          <span>YOUR NEXT CHAPTER STARTS HERE</span>
          <span aria-hidden="true">↗</span>
        </div>
        <div className="signin-content">{children}</div>
        <footer className="signin-footer">
          <span className="footer-dot" /> A small step toward your next
          opportunity.
        </footer>
      </section>
    </main>
  );
}
