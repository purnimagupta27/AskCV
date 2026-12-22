import { resumeTools } from "./skill-gaps.js";

// These are practice prompts, never first-person claims about the candidate.
const technical = [
  ["How did you approach the main task?", "Method", "Walk through the steps and explain why you chose that approach."],
  ["How did you check your result?", "Verification", "Describe what you expected and how you compared it with the outcome."],
  ["What inputs did you need?", "Requirements", "Identify a key input and explain how it shaped your work."],
  ["Which alternative would you consider?", "Tradeoffs", "Compare a real choice you made with another way to solve the same problem."],
  ["What could cause the work to fail?", "Risk assessment", "Give a plausible failure and explain how you would detect it."],
  ["How would you isolate a mistake?", "Diagnosis", "Trace one step at a time and identify what you would check first."],
  ["What would you improve first?", "Evaluation", "Name a limitation and explain how you would measure progress."],
  ["Which step required the most precision?", "Accuracy", "Explain a detail that affects correctness and how to check it."],
  ["How would you make the process repeatable?", "Consistency", "Describe the steps another person would need to reproduce the result."],
  ["What would change if the workload doubled?", "Capacity", "Identify the first constraint and explain how you would address it."],
] as const;
const behavioral = [
  ["How did you decide what to do first?", "Prioritization", "Describe the goal, your first choice and the reason behind it."],
  ["What did you learn from the work?", "Learning", "Explain one lesson and when you would apply it again."],
  ["What part did you personally own?", "Ownership", "Separate your contribution from the wider outcome."],
  ["How did you handle uncertainty?", "Judgment", "Explain what you needed to find out before making a decision."],
  ["When would you ask for help?", "Collaboration", "Describe what you would try independently and when you would seek input."],
  ["How would you explain the outcome to a beginner?", "Clarity", "Give the goal and result in everyday language."],
  ["Which decision would you revisit?", "Reflection", "Discuss what you know now and how it would affect your choice."],
  ["How did you organize your time?", "Planning", "Describe how you divided the work and kept track of progress."],
  ["What feedback would you seek?", "Growth", "Identify an area for review and a specific question you would ask."],
  ["What was most challenging for you?", "Persistence", "Choose a real difficulty and explain your response and what you learned."],
] as const;

export function replacementQuestions(resume: string, projects: {name:string; excerpts:string[]}[],
  kind: "technical" | "behavioral") {
  const text = resume.replace(/\s+/g, " ");
  const anchors = projects.filter(p => p.name.trim() && p.name.length <= 80 && text.includes(p.name) &&
    p.excerpts.some(e => e.trim() && text.includes(e.trim()))).map(p => p.name);
  if (!anchors.length) anchors.push(...resumeTools(resume));
  if (!anchors.length) anchors.push("Your most recent experience on the resume");
  return (kind === "technical" ? technical : behavioral).map(([prompt, intention, answer], i) => ({
    question: anchors[i % anchors.length] + " — " + prompt, intention, answer,
  }));
}
