import { z } from "zod";
import { InvalidOutput } from "./completion.js";
import { sourceQuote } from "./skill-gaps.js";

export const compatibilitySchema = z.object({
  resumeDomain: z.string(),
  jobDomain: z.string(),
  relationship: z.enum(["direct", "adjacent", "career_switch", "unrelated"]),
  reason: z.string().min(1).describe("A non-empty explanation of the professional connection or mismatch, even when both documents are valid."),
  evidence: z.array(z.object({ resumeQuote: z.string(), jobQuote: z.string() })),
});

function specificExcerpt(source: string, quote: string) {
  const excerpt = sourceQuote(source, quote, 300);
  if (!excerpt) return false;
  const words = excerpt.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.some(word => /\p{L}/u.test(word) &&
    !/^(?:a|an|the|and|of|in|for|with|skills?|experience|work|compliance|reporting|research|communication|teamwork|management)$/.test(word));
}

// The model interprets meaning. The server verifies provenance independently.
export function compatibilityError(raw: unknown, resume: string, posting: string) {
  const check = compatibilitySchema.parse(raw);
  if (check.relationship === "unrelated") {
    return "We couldn't find a connection between your resume and this role. Choose a related posting or include relevant coursework, projects or work experience.";
  }
  if (!check.resumeDomain.trim() || !check.jobDomain.trim() || !check.reason.trim() ||
      !check.evidence.some(pair => specificExcerpt(resume, pair.resumeQuote) &&
        specificExcerpt(posting, pair.jobQuote))) {
    throw new InvalidOutput("compatibility_evidence");
  }
}
