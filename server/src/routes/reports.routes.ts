import { Router } from "express";
import type { ErrorRequestHandler } from "express";
import { z } from "zod";
import { InterviewReport } from "../models/interview.model.js";
import type { AuthLocals } from "../types/auth.js";

export const reportsRouter: Router = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const label = z.string().trim().min(1).max(100).regex(/^[^\p{Cc}]+$/u);
const save = z.strictObject({ title: label, targetRole: label });
const search = z.strictObject({ q: z.string().trim().max(100).optional(), before: id.optional() });
const fields = "_id title targetRole matchScore createdAt isSaved";
const pageSize = 12;
const missing = { message: "Report not found." };

function summary(report: Pick<InstanceType<typeof InterviewReport>,
  "_id" | "createdAt" | "title" | "targetRole" | "matchScore" | "isSaved">) {
  return {
    id: report._id.toString(), title: report.title, targetRole: report.targetRole,
    createdAt: report.createdAt ?? report._id.getTimestamp(),
    matchScore: report.matchScore ?? null, isSaved: !!report.isSaved,
  };
}

reportsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

reportsRouter.get("/", async (req, res) => {
  const parsed = search.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ message: "Invalid report search." });
  const { q, before } = parsed.data;
  const term = q && new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const reports = await InterviewReport.find({
    userId: (res.locals as AuthLocals).auth.user.id, isSaved: true,
    ...(before && { _id: { $lt: before } }),
    ...(term && { $or: [{ title: term }, { targetRole: term }] }),
  }).select(fields).sort({ _id: -1 }).limit(pageSize + 1).lean();
  const items = reports.slice(0, pageSize).map(summary);
  return res.json({ items, next: reports.length > pageSize ? items.at(-1)?.id : null });
});

reportsRouter.param("id", (_req, res, next, value) => {
  if (!id.safeParse(value).success) return res.status(404).json(missing);
  res.locals.owned = { _id: value, userId: (res.locals as AuthLocals).auth.user.id };
  next();
});

reportsRouter.get("/:id", async (_req, res) => {
  const report = await InterviewReport.findOne(res.locals.owned)
    .select(fields + " technicalQuestions behavioralQuestions skillGaps skillAnalysis preparationPlans projects").lean();
  if (!report) return res.status(404).json(missing);
  return res.json({
    ...summary(report), technicalQuestions: report.technicalQuestions ?? [],
    behavioralQuestions: report.behavioralQuestions ?? [], projects: report.projects ?? [],
    skillGaps: report.skillGaps ?? [], skillAnalysis: report.skillAnalysis ?? "complete",
    preparationPlan: report.preparationPlans ?? [],
  });
});

reportsRouter.put("/:id/save", async (req, res) => {
  const parsed = save.safeParse(req.body);
  if (!parsed.success) return res.status(422).json({ message: "Enter a title and role of 1–100 characters each." });
  // A repeated save must never overwrite a later rename or change the save date.
  const report = await InterviewReport.findOneAndUpdate(
    { ...res.locals.owned, isSaved: { $ne: true } },
    { $set: { ...parsed.data, isSaved: true, savedAt: new Date() } },
    { returnDocument: "after", runValidators: true },
  ).select(fields).lean() ?? await InterviewReport.findOne({ ...res.locals.owned, isSaved: true }).select(fields).lean();
  if (!report) return res.status(404).json(missing);
  return res.json(summary(report));
});

reportsRouter.patch("/:id", async (req, res) => {
  const parsed = save.pick({ title: true }).safeParse(req.body);
  if (!parsed.success) return res.status(422).json({ message: "Enter a title of 1–100 characters." });
  const report = await InterviewReport.findOneAndUpdate(
    { ...res.locals.owned, isSaved: true }, { $set: parsed.data }, { returnDocument: "after", runValidators: true },
  ).select(fields).lean();
  if (!report) return res.status(404).json(missing);
  return res.json(summary(report));
});

reportsRouter.delete("/:id/save", async (_req, res) => {
  const result = await InterviewReport.updateOne(res.locals.owned, {
    $set: { isSaved: false }, $unset: { savedAt: 1 },
  });
  if (!result.matchedCount) return res.status(404).json(missing);
  return res.status(204).end();
});

const handleFailure: ErrorRequestHandler = (_error, _req, res, _next) => {
  res.status(500).json({ message: "Couldn’t access your reports. Please try again." });
};
reportsRouter.use(handleFailure);
