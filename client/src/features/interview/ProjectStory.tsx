import { useRef, useState } from "react";
import type { ProjectReport, Run } from "./projectApi";

const chapters = ["Technical", "Behavioral", "Skill gaps", "Prep plan"];

export function ProjectStory({
  report,
  requirements,
}: {
  report: ProjectReport;
  requirements: Run["requirements"];
}) {
  const [chapter, setChapter] = useState(0);
  const [target, setTarget] = useState("");
  const content = useRef<HTMLElement>(null);
  const { review } = report;
  const questions = chapter === 0 ? report.technicalQuestions : report.behavioralQuestions;

  function move(to: number, question = "") {
    setTarget(question);
    setChapter(to);
    requestAnimationFrame(() => {
      const panel = content.current;
      const node =
        (question && panel?.querySelector<HTMLElement>("details[open] summary")) || panel;
      node?.focus({ preventScroll: true });
      node?.scrollIntoView({ block: "nearest" });
    });
  }

  function references(ids: string[]) {
    return review.evidence
      .filter((e) => ids.includes(e.id))
      .map((e) => (
        <p key={e.id} className="cv-reference">
          <strong>{e.locator}</strong> {e.observation}
        </p>
      ));
  }

  return (
    <section ref={content} className="cv-card cv-story" tabIndex={-1} aria-label="Interview story">
      <p className="cv-muted">Review coverage · {review.coverage}</p>
      {review.limitations.map((item, i) => (
        <p className="cv-muted" key={i}>
          {item}
        </p>
      ))}
      <nav className="cv-pills" aria-label="Chapters">
        {chapters.map((name, i) => (
          <button key={name} aria-pressed={chapter === i} onClick={() => move(i)}>
            {name}
          </button>
        ))}
      </nav>
      <h2 aria-live="polite">
        {chapter + 1} / 4 · {chapters[chapter]}
      </h2>
      {chapter < 2 && (
        <div key={chapter}>
          {questions.map((q) => (
            <details
              key={q.id}
              name={chapter === 0 ? "technical" : "behavioral"}
              open={target === q.id}
            >
              <summary>
                <span>
                  {q.id} · {q.question}
                </span>
              </summary>
              <p>
                <strong>What it tests</strong>
                {q.intention}
              </p>
              <p>
                <strong>{chapter === 0 ? "Sample answer" : "Answer outline"}</strong>
                {q.answer}
              </p>
              {references(q.evidenceIds)}
            </details>
          ))}
        </div>
      )}
      {chapter === 2 && (
        <>
          <p>
            These findings describe the reviewed material. Unverified skills need a demonstration.
          </p>
          {!review.gaps.length && (
            <p>
              No supported gaps were found in this sample. Review the coverage before drawing
              conclusions.
            </p>
          )}
          {review.gaps.map((g) => (
            <article key={g.id}>
              <small>
                {g.status === "observed" ? "Observed in code" : "Unverified"} · {g.severity}{" "}
                priority
              </small>
              <h3>{g.skill}</h3>
              <p>
                <b>Role requirement</b> ·{" "}
                {requirements.find((r) => r.id === g.requirementId)?.quote}
              </p>
              <p>{g.reason}</p>
              {references(g.evidenceIds)}
              <p>
                <b>Practice</b> · {g.exercise}
              </p>
              <p>
                <b>Success check</b> · {g.successCheck}
              </p>
            </article>
          ))}
        </>
      )}
      {chapter === 3 &&
        report.preparationPlan.map((d) => (
          <article data-practice-day key={d.day}>
            <h3>
              Day {d.day} · {d.focus}
            </h3>
            {d.gapIds.map((id) => (
              <small key={id}>{review.gaps.find((g) => g.id === id)?.skill} </small>
            ))}
            <ul>
              {d.tasks.map((task, i) => (
                <li key={i}>{task}</li>
              ))}
            </ul>
            <p>
              <b>Success check</b> · {d.successCheck}
            </p>
            <div className="cv-pills">
              Rehearse{" "}
              {d.questionIds.map((id) => (
                <button key={id} onClick={() => move(id.startsWith("T") ? 0 : 1, id)}>
                  {id}
                </button>
              ))}
            </div>
          </article>
        ))}
      <div className="cv-row">
        <button disabled={!chapter} onClick={() => move(chapter - 1)}>
          Back
        </button>
        <button className="cv-button" onClick={() => move((chapter + 1) % 4)}>
          {chapters[chapter + 1] ?? "Start over"}
        </button>
      </div>
    </section>
  );
}
