import mongoose from "mongoose";
import type { Project, ProjectReport, Requirement } from "../schemas/project-report.js";

export type Entry = Project & {
  excerpts: string[];
  status: "pending" | "running" | "failed" | "complete";
  report?: ProjectReport;
  error?: string;
  attempt?: string;
  lease?: number;
};
export type Run = {
  target: string;
  id: string;
  owner: string;
  version: number;
  expires: number | null;
  confirmed: boolean;
  projects: Entry[];
  requirements: Requirement[];
  warnings: string[];
  matchScore: number;
};
const schema = new mongoose.Schema(
  {
    _id: String,
    owner: { type: String, required: true },
    version: Number,
    expiresAt: { type: Date, expires: 0 },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { versionKey: false },
);
const Model = mongoose.model("ProjectRun", schema);
function document({ id, owner, version, expires, ...data }: Run) {
  return { _id: id, owner, version, expiresAt: expires === null ? null : new Date(expires), data };
}
// The version check protects sibling results from concurrent writes.
export const store = {
  async create(run: Run) {
    await Model.create(document(run));
  },
  async load(id: string, owner: string): Promise<Run | null> {
    const row = await Model.findOne({ _id: id, owner }).lean();
    return row
      ? { ...row.data, id, owner, version: row.version, expires: row.expiresAt?.getTime() ?? null }
      : null;
  },
  async save(run: Run) {
    const { data, expiresAt } = document(run);
    const result = await Model.updateOne(
      { _id: run.id, owner: run.owner, version: run.version },
      { $set: { data, expiresAt }, $inc: { version: 1 } },
    );
    return result.modifiedCount === 1;
  },
};
