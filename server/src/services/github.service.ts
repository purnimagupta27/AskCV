import { z } from "zod";
import { requestJson } from "./rag-http.js";

export const MAX_REPOSITORIES = 3;
const shaSchema = z.string().regex(/^[a-f0-9]{40}$/);
const ownerPattern = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;
const repoPattern = /^(?!\.{1,2}$)[a-z0-9_.-]{1,100}$/i;

// Accept explicit public repository links, never arbitrary URL hosts or profile links.
export function extractRepositories(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'()\[\]{}]+/gi)) {
    try {
      const url = new URL(match[0].replace(/[.,;:!?]+$/, ""));
      if (url.protocol !== "https:" || url.hostname !== "github.com" ||
        url.username || url.password || url.port || url.search || url.hash) continue;
      const segments = url.pathname.replace(/\/$/, "").split("/").slice(1);
      const [owner, name] = segments;
      const repo = name?.replace(/\.git$/i, "");
      if (segments.length !== 2 || !owner || !repo ||
        !ownerPattern.test(owner) || !repoPattern.test(repo)) continue;
      found.add((owner + "/" + repo).toLowerCase());
      if (found.size === MAX_REPOSITORIES) break;
    } catch { /* Ignore malformed URLs. */ }
  }
  return [...found];
}

export type GitFile = { path: string; sha: string };
export type PublicSnapshot = { repository: string; commit: string; tree: string };

export function createGithubClient(token?: string, request = requestJson) {
  const get = (path: string, signal: AbortSignal, maxBytes?: number) => request(
    "https://api.github.com" + path,
    { headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "AskCV",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    } }, signal, maxBytes,
  );
  return {
    async snapshot(repository: string, signal: AbortSignal): Promise<PublicSnapshot> {
      const [owner, name, ...rest] = repository.split("/");
      if (rest.length || !owner || !name || !ownerPattern.test(owner) || !repoPattern.test(name)) throw Error("Invalid repository");
      const root = "/repos/" + repository;
      const metadata = z.object({
        full_name: z.string(), private: z.boolean(), default_branch: z.string(),
        visibility: z.string(),
      }).parse(await get(root, signal));
      if (metadata.private || metadata.visibility !== "public" || metadata.full_name.toLowerCase() !== repository) {
        throw Error("Only public repositories are supported");
      }
      const result = z.object({
        sha: shaSchema, commit: z.object({ tree: z.object({ sha: shaSchema }) }),
      }).parse(await get(root + "/commits/" + encodeURIComponent(metadata.default_branch), signal));
      return { repository, commit: result.sha, tree: result.commit.tree.sha };
    },
    async files(snapshot: PublicSnapshot, signal: AbortSignal): Promise<GitFile[]> {
      const result = z.object({
        truncated: z.boolean(),
        tree: z.array(z.object({
          path: z.string(), type: z.string(), mode: z.string(), sha: z.string(), size: z.number().optional(),
        })),
      }).parse(await get("/repos/" + snapshot.repository + "/git/trees/" + snapshot.tree + "?recursive=1", signal, 8 * 1024 * 1024));
      if (result.truncated) throw Error("Repository tree exceeded limit");
      return result.tree.filter(file => file.type === "blob" && /^100(644|755)$/.test(file.mode) &&
        file.size !== undefined && file.size > 0 && file.size <= 24_000 &&
        shaSchema.safeParse(file.sha).success && allowedPath(file.path))
        .map(({ path, sha }) => ({ path, sha }));
    },
    async read(snapshot: PublicSnapshot, file: GitFile, signal: AbortSignal): Promise<string> {
      const data = z.object({ encoding: z.literal("base64"), content: z.string(), sha: shaSchema })
        .parse(await get("/repos/" + snapshot.repository + "/git/blobs/" + file.sha, signal, 64_000));
      if (data.sha !== file.sha) throw Error("Unexpected blob version");
      const bytes = Buffer.from(data.content, "base64");
      if (bytes.length > 24_000 || bytes.includes(0)) throw Error("Invalid source file");
      return bytes.toString("utf8");
    },
  };
}

export function allowedPath(path: string): boolean {
  if (path.length > 220 || /[\\\x00-\x1f]/.test(path)) return false;
  if (path.split("/").some(part => !part || part.startsWith(".") ||
    /^(node_modules|dist|build|coverage|vendor|assets|public|fixtures|secrets?|credentials?|certs?|keys?)$/i.test(part))) return false;
  if (/(?:secret|credential|private[-_.]?key|config|\.min\.|\.lock|lock\.json)/i.test(path)) return false;
  return /\.(?:[cm]?[jt]sx?|py|java|go|rs|rb|php|cs|sql|prisma|kt)$/i.test(path) || /(?:^|\/)package\.json$/i.test(path);
}
