import { z } from "zod";
import { requestJson } from "./rag-http.js";

export function createEmbedder(url: string, model: string, size: number) {
  return async (texts: string[], kind: "document" | "query", signal: AbortSignal): Promise<number[][]> => {
    if (!texts.length) return [];
    const prefix = model.startsWith("nomic-embed-text")
      ? (kind === "document" ? "search_document: " : "search_query: ") : "";
    const inputs = texts.map(text => prefix + text);
    const response = z.object({ embeddings: z.array(z.array(z.number().finite())) })
      .parse(await requestJson(url.replace(/\/+$/, "") + "/api/embed", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, input: inputs, truncate: false }),
      }, signal, 4 * 1024 * 1024));
    if (response.embeddings.length !== texts.length ||
      response.embeddings.some(vector => vector.length !== size || !vector.some(n => n !== 0))) {
      throw Error("Embedding dimensions or count did not match");
    }
    return response.embeddings;
  };
}
