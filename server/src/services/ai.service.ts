import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_GENAI_API_KEY || "",
});


export async function invokeGeminiAi(){
    const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: "Hello gemini! Explain what can you do?",
    })

    console.log("Gemini AI Response:", response.text);
}