import { API_URL } from "../../lib/auth-client";
import type { ReportContent, SkillAnalysis } from "./report";

export type ReportInfo = {
  id: string;
  title: string;
  targetRole: string;
  isSaved: boolean;
  createdAt: string;
  matchScore: number | null;
};
export type Report = ReportContent & Partial<ReportInfo> & { id: string; skillAnalysis: SkillAnalysis };
export type ReportList = { items: ReportInfo[]; next: string | null };
export type Labels = Pick<ReportInfo, "title" | "targetRole">;

export function roleFromPosting(job: string) {
  const role = job.match(/^\s*(?:job title|role|position|target role)\s*[:–-]\s*([^\n\r|;]+)/im)?.[1]
    ?.split(/\s+(?:experience|location|company|salary|requirements)\s*:/i)[0]?.trim();
  return role && role.length <= 100 ? role : "";
}

export async function reportsApi<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(API_URL + "/api/interview/reports" + path, {
    credentials: "include", cache: "no-store", ...options,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(response.status === 401 ? "Your session expired. Please sign in again."
      : data?.message || "Couldn’t access your reports. Please try again.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function saveReport(id: string, labels: Labels) {
  return reportsApi<ReportInfo>("/" + id + "/save", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: labels.title, targetRole: labels.targetRole }),
  });
}
