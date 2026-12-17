import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { store, type Entry, type Run } from "../models/project-run.model.js";
import { projectSchema, type ProjectReport } from "../schemas/project-report.js";
import { InputError, readResumeInput } from "../services/resume-input.js";
import { validateInterviewInput } from "../services/interview-validation.service.js";
import { discover, redact } from "../services/project-extraction.js";
import { readSources, validSource, SourceError } from "../services/github-source.js";
import { reviewProject } from "../services/project-review.js";
import { generateProjectReport } from "../services/project-report.js";
import type { AuthLocals } from "../types/auth.js";

type Reply = Response<unknown, AuthLocals>;
type Dependencies = {
  store: typeof store;
  build: (project: Entry, run: Run) => Promise<ProjectReport>;
};
const DAY = 86400000;
const LEASE = 120000;
function view(run: Run) {
  return {
    runId: run.id,
    confirmed: run.confirmed,
    matchScore: run.matchScore,
    requirements: run.requirements,
    warnings: run.warnings,
    projects: run.projects.map((p) => ({
      id: p.id,
      name: p.name,
      sources: p.sources,
      contribution: p.contribution,
      mode: p.mode,
      resumeRefs: p.resumeRefs,
      excerpts: run.confirmed ? [] : p.excerpts,
      consent: p.consent,
      report: p.report,
      error: p.error,
      status: p.status === "running" && (p.lease ?? 0) < Date.now() ? "pending" : p.status,
    })),
  };
}

const errorReply = (res: Reply, status: number, message: string) =>
  res.status(status).json({ message });
export function createProjectRunController(deps: Dependencies) {
  const load = async (req: Request, res: Reply) => {
    const run = await deps.store.load(String(req.params.runId), res.locals.auth.user.id);
    return run && (!run.expires || run.expires > Date.now()) ? run : null;
  };
  const missing = (res: Reply) => errorReply(res, 404, "Report unavailable or expired.");

  async function discoverRun(req: Request, res: Reply) {
    try {
      const input = await readResumeInput(req);
      if (
        input.resumeText.length > 120000 ||
        input.jobDescription.length > 16000 ||
        input.selfDescription.length > 3000
      )
        return errorReply(res, 422, "Shorten the resume or descriptions and try again.");
      const validation = await validateInterviewInput(input);
      if (!validation.valid) throw new InputError(validation.errors);
      const found = await discover(input);
      const run: Run = {
        ...found,
        id: randomUUID(),
        owner: res.locals.auth.user.id,
        version: 0,
        expires: Date.now() + DAY,
        confirmed: false,
        projects: found.projects.map((p) => ({ ...p, status: "pending" })),
      };
      await deps.store.create(run);
      return res.status(201).json(view(run));
    } catch (e) {
      if (e instanceof InputError)
        return res.status(422).json({ message: "Check your inputs.", errors: e.errors });
      return errorReply(
        res,
        (e as { status?: number })?.status === 429 ? 429 : 502,
        "Could not extract projects. Please retry.",
      );
    }
  }

  async function getRun(req: Request, res: Reply) {
    const run = await load(req, res);
    return run ? res.status(200).json(view(run)) : missing(res);
  }

  async function confirmProjects(req: Request, res: Reply) {
    const run = await load(req, res);
    if (!run) return missing(res);
    if (run.projects.some((p) => p.status !== "pending"))
      return errorReply(res, 409, "Review already started.");
    const list = z.array(projectSchema).min(1).max(30).safeParse(req.body?.projects);
    if (
      !list.success ||
      new Set(list.data.map((p) => p.id)).size !== list.data.length ||
      list.data.some(
        (p) =>
          p.mode === "code" && (!p.consent || !p.sources.length || !p.sources.every(validSource)),
      )
    )
      return errorReply(
        res,
        422,
        "Check project names, repository paths and permission to review code.",
      );
    run.projects = list.data.map((p) => {
      const original = run.projects.find((item) => item.id === p.id);
      const keep =
        original &&
        p.keepEvidence !== false &&
        original.name === p.name &&
        (p.mode === "resume-only" ||
          JSON.stringify(original.sources) === JSON.stringify(p.sources));
      return {
        ...p,
        id: original?.id ?? randomUUID(),
        resumeRefs: keep ? original.resumeRefs : [],
        excerpts: keep ? original.excerpts : [],
        name: redact(p.name),
        contribution: redact(p.contribution),
        sources: p.mode === "code" ? p.sources : [],
        consent: p.mode === "code",
        status: "pending",
      };
    });
    run.confirmed = true;
    if (!(await deps.store.save(run)))
      return errorReply(res, 409, "Project list changed. Refresh to continue.");
    return res.status(200).json(view(run));
  }

  async function generateProject(req: Request, res: Reply) {
    const id = String(req.params.projectId);
    const attempt = randomUUID();
    async function update(fn: (entry: Entry, run: Run) => void) {
      for (let tries = 0; tries < 5; tries++) {
        const current = await load(req, res);
        const item = current?.projects.find((p) => p.id === id);
        if (!current || !item || item.attempt !== attempt || item.status !== "running")
          return false;
        fn(item, current);
        if (await deps.store.save(current)) return true;
      }
      return false;
    }

    const run = await load(req, res);
    const project = run?.projects.find((p) => p.id === id);
    if (!run || !project) return missing(res);
    if (!run.confirmed) return errorReply(res, 422, "Confirm your project list first.");
    if (project.status === "complete") return res.status(200).json(project.report);
    if (project.status === "running" && (project.lease ?? 0) > Date.now())
      return res.status(202).json({ status: "running" });
    if (req.body?.resumeOnly === true && project.status === "failed") {
      project.mode = "resume-only";
      project.sources = [];
      project.consent = false;
    }
    delete project.error;
    Object.assign(project, { attempt, status: "running", lease: Date.now() + LEASE });
    if (!(await deps.store.save(run)))
      return errorReply(res, 409, "Another review started. Refresh for progress.");
    const timer = setInterval(() => {
      void update((p) => {
        p.lease = Date.now() + LEASE;
      }).catch(() => {
        /* Lease expiry permits recovery. */
      });
    }, LEASE / 3);
    try {
      const report = await deps.build(project, run);
      const written = await update((entry, current) => {
        entry.status = "complete";
        entry.report = report;
        if (current.projects.every((p) => p.status === "complete")) current.expires = null;
      });
      return written
        ? res.status(201).json(report)
        : errorReply(res, 409, "Review changed. Refresh for progress.");
    } catch (e) {
      const message =
        e instanceof SourceError ? e.message : "Review incomplete. Retry this project.";
      await update((entry) => {
        entry.status = "failed";
        entry.error = message;
      });
      return errorReply(
        res,
        e instanceof SourceError
          ? e.status
          : (e as { status?: number })?.status === 429
            ? 429
            : 502,
        message,
      );
    } finally {
      clearInterval(timer);
    }
  }
  return { discoverRun, getRun, confirmProjects, generateProject };
}

export const projectRuns = createProjectRunController({
  store,
  async build(project, run) {
    const snapshots = await readSources(project);
    const review = await reviewProject(project, snapshots, run.requirements);
    return generateProjectReport(project, review, run.requirements, undefined, run.target);
  },
});
