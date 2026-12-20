# GitHub RAG in AskCV

AskCV generates one combined interview report. Retrieval-augmented generation (RAG) adds a small set of relevant public source-code excerpts to the existing generation request. Resume and job-description analysis still works without GitHub.

## Local setup

Start Docker Desktop and wait until the Docker engine is running. From the project root:

```sh
docker compose -f compose.rag.yml up -d
docker compose -f compose.rag.yml exec ollama ollama pull nomic-embed-text
```

Add these settings to the existing `server/.env`. Keep your existing MongoDB, Google and Groq credentials.

```dotenv
QDRANT_URL=http://localhost:6333
OLLAMA_URL=http://localhost:11434
EMBEDDING_MODEL=nomic-embed-text
EMBEDDING_DIMENSIONS=768
# Optional public-repository read token for GitHub API rate limits
GITHUB_TOKEN=
# Set this for a secured Qdrant instance or Qdrant Cloud
QDRANT_API_KEY=
```

Both service ports are bound to localhost in the local Compose file. Use an authenticated Qdrant endpoint and a trusted embedding service for a hosted deployment. The remote embedding service would receive query text derived from the resume and JD. The default embedding model runs locally through Ollama. The dimension must match the model; changing models or dimensions creates a separate Qdrant collection. If you update a model in place or change the indexing strategy, use a new collection version to avoid incompatible cached vectors.

Open http://localhost:6333/dashboard to inspect collections after a successful index. Documents and their embeddings are stored in Qdrant's persistent volume. MongoDB still stores reports and question source references. No resume or JD text is written into the vector database.

## Request flow

1. `InterviewPages.tsx` submits the PDF, job description, optional self-description and optional repository links in one multipart request.
2. `resume-input.ts` extracts PDF text and inspects hyperlink annotations separately. Either visible repository URLs or embedded links can be discovered.
3. `interview.controller.ts` verifies the inputs through the existing Groq validation service. Invalid inputs stop before repository access.
4. `github.service.ts` discovers up to three unique public repository URLs. It checks public visibility and resolves a commit and Git tree. It only accesses GitHub's API, rejects redirects and skips symlinks, large files, secret folders and binary assets.
5. `code-analysis.service.ts` selects up to twelve source files per repository and breaks them into bounded, overlapping line chunks. Each chunk has a deterministic UUID, repository, commit, path, line range and code.
6. `embedding.service.ts` sends the code chunks to Ollama in batches of eight. It also embeds a bounded resume/JD search query once per report. These are embedding requests, separate from Groq.
7. `qdrant.service.ts` initializes a cosine-distance collection, indexes metadata filters, writes the chunk vectors and records the completed index. The index key is the repository plus the commit SHA.
8. `rag.service.ts` searches Qdrant for the closest code vectors within each permitted repository and commit. It reuses unchanged indexes. Results from different repositories are interleaved under a single 2,800-character serialized context budget (up to six chunks).
9. `ai.service.ts` includes the retrieved excerpts in the existing second Groq request. A code-related technical question may refer to a supplied chunk ID. The backend resolves only known IDs into code references and never accepts AI-generated URLs.
10. `skill-gaps.ts` compares JD and resume evidence as before. Repository access alone does not establish that the candidate wrote the code or possesses a skill.
11. `interview.model.ts` persists the report, source references and retrieval status. The result page shows source links pinned to the retrieved commit and line range.

## Example request counts

For a normal successful report, there are still two Groq requests (validation and report generation), one browser generation request and one report write in MongoDB.

For one public repository with 12 selected files:

| Operation | Cold | Cached |
| --- | ---: | ---: |
| GitHub REST requests | 15 (metadata, commit, tree, 12 blobs) | 2 (metadata and commit) |
| Ollama embedding requests | 1 query + up to 6 document batches | 1 query |
| Qdrant requests (existing compatible collection and filter indexes) | 5 (collection, manifest check, chunks write, manifest write, search) | 3 (collection, manifest check, search) |
| Groq requests | 2 | 2 |

Collection creation and index initialization add calls on first use. Retries and skill-evidence repairs can add Groq requests. Source code still adds input tokens; the context budget is a character cap and not an exact tokenizer measurement.

## Failure behavior and limitations

- Unreachable GitHub, Ollama or Qdrant services, private repositories, a missing model, or an exhausted retrieval deadline cause a resume-only or partially grounded report. A compact retry can drop source context if Groq rejects the grounded report.
- Only explicit public repository root URLs are supported. GitHub profile links and arbitrary URLs are ignored. Up to three repositories, twelve files and 48 chunks per repository are indexed. This is a bounded preview of a codebase; absence of a file in the index is not evidence that it does not exist.
- Downloaded code is never executed. Known credential locations and recognizable credential strings are excluded, but filtering cannot guarantee that public code contains no secrets. Do not index repositories containing secrets.
- Repository visibility is rechecked before using the cache. Previously indexed public code remains in Qdrant until removed by an administrator; production needs a retention and deletion strategy. Do not expose Qdrant's port or credentials to browsers.
- Retrieval is synchronous with a 45-second overall retrieval deadline and per-service request timeouts. Production traffic may require job queues, per-user quotas and cache retention policies.

## Test

```sh
cd server
pnpm run typecheck
pnpm test
```

The RAG tests use an HTTP test server that simulates Ollama and Qdrant REST responses, a synthetic repository, and mocked Groq completions. They exercise index reuse, repository and commit filters, provider failure, bounded retrieval, and safe source references. For a live check, start the two services, pull the embedding model, then submit a valid resume and public project URL through the application.
