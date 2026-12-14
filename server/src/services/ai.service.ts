import { z } from "zod";
import Groq from "groq-sdk";

const ai = new Groq({ apiKey: process.env.GROQ_API_KEY });

const interviewReportSchema = z.object({
  matchScore: z
    .number()
    .describe(
      "The match score between the candidate's resume and the job description.",
    ),
  technicalQuestions: z
    .array(
      z.object({
        question: z
          .string()
          .describe(
            "The technical question can be asked during the interview.",
          ),
        intention: z
          .string()
          .describe("The intention behind the technical question."),
        answer: z.string().describe("The answer to the technical question."),
      }),
    )
    .describe(
      "A list of technical questions that can be asked during the interview.",
    ),

  behavioralQuestions: z
    .array(
      z.object({
        question: z
          .string()
          .describe(
            "The behavioral question can be asked during the interview.",
          ),
        intention: z
          .string()
          .describe("The intention behind the behavioral question."),
        answer: z.string().describe("The answer to the behavioral question."),
      }),
    )
    .describe(
      "A list of behavioral questions that can be asked during the interview.",
    ),

  skillGaps: z
    .array(
      z.object({
        skill: z.string().describe("The skill that the candidate is lacking."),
        severity: z
          .enum(["low", "medium", "high"])
          .describe("The severity of the skill gap."),
      }),
    )
    .describe("A list of skill gaps that the candidate has."),

  preparationPlan: z
    .array(
      z.object({
        day: z.number().describe("The day of the preparation plan."),
        focus: z
          .string()
          .describe("The focus of the preparation plan for that day."),
        tasks: z
          .array(z.string())
          .describe(
            "The tasks to be completed for that day's preparation plan.",
          ),
      }),
    )
    .describe("A list of preparation steps for the interview."),
});

export async function generateInterviewReport({
  resume,
  selfDescription,
  jobDescription,
}: {
  resume: string;
  selfDescription: string;
  jobDescription: string;
}) {
  const prompt = `
You are an AI assistant that generates a comprehensive interview report based on the candidate's resume, self-description, and job description. The report should include the following sections:  
1. Match Score: A numerical score indicating how well the candidate's resume matches the job description.  
2. Technical Questions: A list of technical questions that can be asked during the interview, along with their intentions and answers.  
3. Behavioral Questions: A list of behavioral questions that can be asked during the interview, along with their intentions and answers.  
4. Skill Gaps: A list of skill gaps that the candidate has, along with their severity (low, medium, high).  
5. Preparation Plan: A list of preparation steps for the interview, including the day, focus, and tasks to be completed.`;

  const response = await ai.chat.completions.create({
    model: "openai/gpt-oss-20b",
    messages: [
      { role: "system", content: prompt },
      {
        role: "user",
        content: JSON.stringify({ resume, selfDescription, jobDescription }),
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "interview_report",
        strict: true,
        schema: z.toJSONSchema(interviewReportSchema),
      },
    },
  });

  const text = response.choices[0]?.message?.content;

  if (!text?.trim()) {
    throw new Error("Groq returned no text for the interview report.");
  }

  console.log("Interview Report Response:", interviewReportSchema.parse(JSON.parse(text)));
}
