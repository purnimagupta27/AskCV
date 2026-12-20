import { createGithubClient, extractRepositories } from "./github.service.js";
import { chunkFile, indexChunks, limitContext, selectFiles } from "./code-analysis.service.js";
import { createEmbedder } from "./embedding.service.js";
import { createQdrantStore } from "./qdrant.service.js";
import type { CodeChunk, CodeContext, RepositoryStatus } from "./rag.types.js";

type RagInput = { resume: string; jobDescription: string; repositoryLinks?: string };
type RagServices = {
  github: ReturnType<typeof createGithubClient>;
  embed: ReturnType<typeof createEmbedder>;
  store: ReturnType<typeof createQdrantStore>;
};

export function createCodeRetriever(services: RagServices) {
  return async (input: RagInput, signal = AbortSignal.timeout(45_000)): Promise<CodeContext | undefined> => {
    const repositories = extractRepositories([input.repositoryLinks ?? "", input.resume].join("\n"));
    if (!repositories.length) return undefined;
    const statuses: RepositoryStatus[] = repositories.map(repository => ({ repository, status: "unavailable" }));
    const groups: CodeChunk[][] = [];
    // Keep query vectors ephemeral: resumes and JDs are never Qdrant payloads.
    const query = [
      "Relevant implementation for a technical interview.",
      "Target role: " + input.jobDescription.slice(0, 1600),
      "Resume project claims: " + input.resume.slice(0, 2400),
    ].join("\n");
    let vector: number[];
    try {
      await services.store.ensure(signal);
      const [queryVector] = await services.embed([query], "query", signal);
      if (!queryVector) throw Error("No query vector");
      vector = queryVector;
    } catch {
      return { repositories: statuses, chunks: [] };
    }
    for (const entry of statuses) {
      if (signal.aborted) break;
      try {
        const snapshot = await services.github.snapshot(entry.repository, signal);
        const repoKey = snapshot.repository + "@" + snapshot.commit;
        const cached = await services.store.hasIndex(repoKey, signal);
        if (!cached) {
          const files = selectFiles(await services.github.files(snapshot, signal));
          const fileChunks: CodeChunk[][] = [];
          for (const file of files) {
            // A failed download must not mark an incomplete index as cached.
            const code = await services.github.read(snapshot, file, signal);
            fileChunks.push(chunkFile(snapshot, file, code));
          }
          const chunks = indexChunks(fileChunks);
          if (!chunks.length) continue;
          const vectors: number[][] = [];
          for (let i = 0; i < chunks.length; i += 8) {
            vectors.push(...await services.embed(chunks.slice(i, i + 8).map(chunk =>
              chunk.path + "\n" + chunk.code), "document", signal));
          }
          await services.store.saveIndex(repoKey, chunks, vectors, signal);
        }
        const hits = (await services.store.search(repoKey, vector, signal)).filter(chunk =>
          chunk.repository === snapshot.repository && chunk.commit === snapshot.commit);
        if (!hits.length) continue;
        groups.push(hits);
        entry.status = cached ? "cached" : "indexed";
      } catch {
        // GitHub, Ollama or Qdrant failure must not fail the combined report.
      }
    }
    return { repositories: statuses, chunks: limitContext(groups) };
  };
}

export async function retrieveCodeContext(input: RagInput): Promise<CodeContext | undefined> {
  const repositories = extractRepositories([input.repositoryLinks ?? "", input.resume].join("\n"));
  if (!repositories.length) return input.repositoryLinks?.trim() ? { repositories: [], chunks: [] } : undefined;
  const url = process.env.QDRANT_URL;
  const ollama = process.env.OLLAMA_URL;
  const model = process.env.EMBEDDING_MODEL || "nomic-embed-text";
  const size = Number(process.env.EMBEDDING_DIMENSIONS ?? 768);
  if (!url || !ollama || !Number.isInteger(size) || size < 1 || size > 4096) {
    return { repositories: repositories.map(repository => ({ repository, status: "unavailable" })), chunks: [] };
  }
  return createCodeRetriever({
    github: createGithubClient(process.env.GITHUB_TOKEN),
    embed: createEmbedder(ollama, model, size),
    store: createQdrantStore(url, process.env.QDRANT_API_KEY, model, size),
  })(input);
}
