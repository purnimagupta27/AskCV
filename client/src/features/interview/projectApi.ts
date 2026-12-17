import { API_URL } from "../../lib/auth-client";

export type Source = { repo: string; folder: string };
type Question = {
  id: string;
  question: string;
  intention: string;
  answer: string;
  evidenceIds: string[];
};
export type ProjectReport = {
  projectId: string;
  technicalQuestions: Question[];
  behavioralQuestions: Question[];
  review: {
    coverage: string;
    limitations: string[];
    evidence: { id: string; kind: string; locator: string; observation: string }[];
    gaps: {
      id: string;
      skill: string;
      requirementId: string;
      status: string;
      severity: string;
      reason: string;
      exercise: string;
      successCheck: string;
      evidenceIds: string[];
    }[];
  };
  preparationPlan: {
    day: number;
    focus: string;
    tasks: string[];
    questionIds: string[];
    gapIds: string[];
    successCheck: string;
  }[];
};
export type Project = {
  id: string;
  name: string;
  excerpts?: string[];
  keepEvidence?: boolean;
  resumeRefs: string[];
  sources: Source[];
  mode: "code" | "resume-only";
  contribution: string;
  consent: boolean;
  status: "pending" | "running" | "failed" | "complete";
  error?: string;
  report?: ProjectReport;
};
export type Run = {
  runId: string;
  confirmed: boolean;
  matchScore: number;
  projects: Project[];
  warnings: string[];
  requirements: { id: string; quote: string; required: boolean }[];
};
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(API_URL + "/api/interview/runs" + path, {
    credentials: "include",
    cache: "no-store",
    ...init,
  });
  const data = await response.json();
  if (!response.ok)
    throw Error(
      [data.message, ...Object.values(data.errors ?? {})].filter(Boolean).join(" ") ||
        "Please retry.",
    );
  return response.status === 202 ? ("running" as T) : data;
}
const json = (method: string, data: unknown) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});
export const discoverRun = (body: FormData) => request<Run>("", { method: "POST", body });
export const getRun = (id: string) => request<Run>("/" + encodeURIComponent(id));
export const confirmProjects = (id: string, projects: Project[]) =>
  request<Run>("/" + id + "/projects", json("PUT", { projects }));
export const generateProject = (id: string, projectId: string, resumeOnly = false) =>
  request<ProjectReport | "running">(
    "/" + id + "/projects/" + projectId + "/report",
    json("POST", { resumeOnly }),
  );
