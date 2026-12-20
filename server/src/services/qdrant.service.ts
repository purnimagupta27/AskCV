import { z } from "zod";
import { requestJson, ServiceHttpError } from "./rag-http.js";
import { pointId } from "./code-analysis.service.js";
import type { CodeChunk } from "./rag.types.js";

const chunkSchema = z.object({
  id: z.string(), repository: z.string(), commit: z.string().regex(/^[a-f0-9]{40}$/),
  path: z.string().max(220), startLine: z.number().int().positive(),
  endLine: z.number().int().positive(), code: z.string().max(650),
});

export function createQdrantStore(url: string, key: string | undefined, model: string, size: number) {
  // Separate incompatible embedding models, dimensions and indexing versions.
  const collection = "askcv_code_v1_" + pointId(model + ":" + size).replaceAll("-", "");
  const root = url.replace(/\/+$/, "") + "/collections/" + collection;
  const call = (path: string, method: string, data: unknown, signal: AbortSignal) =>
    requestJson(root + path, {
      method, headers: {
        "Content-Type": "application/json",
        ...(key ? { "api-key": key } : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    }, signal, 4 * 1024 * 1024);
  const marker = (repoKey: string) => pointId("manifest:" + repoKey);
  return {
    async ensure(signal: AbortSignal) {
      let info: unknown;
      try { info = await call("", "GET", undefined, signal); }
      catch (error) {
        if (!(error instanceof ServiceHttpError) || error.status !== 404) throw error;
        try { await call("", "PUT", { vectors: { size, distance: "Cosine" } }, signal); }
        catch (createError) {
          // Concurrent creation may return a conflict; verify existence.
          if (!(createError instanceof ServiceHttpError) || createError.status !== 409) throw createError;
        }
        info = await call("", "GET", undefined, signal);
      }
      const schema = z.object({ result: z.object({
        payload_schema: z.record(z.string(), z.unknown()).default({}),
        config: z.object({ params: z.object({
          vectors: z.object({ size: z.number(), distance: z.string() }),
        }) }),
      }) }).parse(info).result;
      if (schema.config.params.vectors.size !== size || schema.config.params.vectors.distance !== "Cosine") {
        throw Error("Incompatible Qdrant collection");
      }
      // Hosted Qdrant can require indexes for filtered search.
      for (const field_name of ["repoKey", "kind"]) {
        if (!(field_name in schema.payload_schema)) {
          await call("/index?wait=true", "PUT", { field_name, field_schema: "keyword" }, signal);
        }
      }
    },
    async hasIndex(repoKey: string, signal: AbortSignal): Promise<boolean> {
      try {
        const result = z.object({ result: z.object({ payload: z.object({
          kind: z.literal("manifest"), repoKey: z.string(),
        }) }) }).parse(await call("/points/" + marker(repoKey), "GET", undefined, signal));
        return result.result.payload.repoKey === repoKey;
      } catch (error) {
        if (error instanceof ServiceHttpError && error.status === 404) return false;
        throw error;
      }
    },
    async saveIndex(repoKey: string, chunks: CodeChunk[], vectors: number[][], signal: AbortSignal) {
      if (!chunks.length || chunks.length !== vectors.length) throw Error("Empty or incomplete index");
      await call("/points?wait=true", "PUT", { points: chunks.map((chunk, i) => ({
        id: chunk.id, vector: vectors[i], payload: { ...chunk, repoKey, kind: "chunk" },
      })) }, signal);
      // Mark complete only after the chunk write succeeds. Never retrieve a partial index.
      await call("/points?wait=true", "PUT", { points: [{
        id: marker(repoKey), vector: vectors[0], payload: { repoKey, kind: "manifest" },
      }] }, signal);
    },
    async search(repoKey: string, vector: number[], signal: AbortSignal): Promise<CodeChunk[]> {
      const result = z.object({ result: z.object({ points: z.array(z.object({
        payload: chunkSchema.extend({ repoKey: z.string(), kind: z.literal("chunk") }),
      })) }) }).parse(await call("/points/query", "POST", {
        query: vector,
        filter: { must: [
          { key: "repoKey", match: { value: repoKey } },
          { key: "kind", match: { value: "chunk" } },
        ] },
        limit: 3, with_payload: true, with_vector: false,
      }, signal));
      return result.result.points.filter(point => point.payload.repoKey === repoKey)
        .map(point => chunkSchema.parse(point.payload));
    },
  };
}
