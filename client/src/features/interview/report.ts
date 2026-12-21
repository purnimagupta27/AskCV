export type Question = { question: string; intention: string; answer: string };
export type SkillGap = { skill: string; reason: string };
export type SkillAnalysis = "partial" | "complete" | "unavailable" | "unspecified";

export type ReportContent = {
  matchScore: number;
  technicalQuestions: Question[];
  behavioralQuestions: Question[];
  skillGaps: SkillGap[];
  skillAnalysis?: SkillAnalysis;
  preparationPlan: { day: number; focus: string; tasks: string[] }[];
};

export function gapNotice(analysis: SkillAnalysis | undefined, count: number) {
  if (analysis === "unavailable") return "We couldn't check your skills. Please try again.";
  if (analysis === "unspecified") return "We couldn't identify any specific hard skills in this posting.";
  if (analysis === "partial") return count
    ? "Some details couldn't be verified. These gaps may be incomplete."
    : "No missing hard skills found in the requirements we could verify.";
  return count ? "" : "No missing hard skills found.";
}
