import type { Project, Source } from "../schemas/project-report.js";
import { redact } from "./project-extraction.js";

type FileEntry = { path: string; sha: string; size: number; mode: string; type: string };
export type Snapshot = Source & {
  revision: string;
  files: { path: string; lines: string[] }[];
  skipped: number;
  limitations: string[];
};
export class SourceError extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message);
  }
}
export function validSource({ repo, folder }: Source) {
  return (
    /^[\w-]+\/[\w.-]+$/.test(repo) &&
    !repo.split("/").some((s) => /^\.{1,2}$/.test(s)) &&
    (!folder || folder.split("/").every((s) => /^[\w .@()-]+$/.test(s) && !/^\.{1,2}$/.test(s)))
  );
}

const eligible = (file: FileEntry) =>
  file.type === "blob" &&
  /^100(644|755)$/.test(file.mode) &&
  /^[a-f0-9]{40}$/.test(file.sha) &&
  file.size > 0 &&
  file.size <= 65536 &&
  !/(^|\/)(\.|node_modules\/|vendor\/|dist\/|build\/|coverage\/)|\.min\.|lock\.json|credential|secret|password|private.key|generated/i.test(
    file.path,
  ) &&
  /\.(tsx?|jsx?|mjs|py|go|rs|java|kt|php|cs|rb|cpp|c|swift|dart|vue|svelte|sql|html|css)$|(^|\/)package\.json$/i.test(
    file.path,
  );

function rank(path: string) {
  if (/(^|\/)(app|main|index|server)\.|controller|service/i.test(path)) return 0;
  if (/test|spec|package\.json/i.test(path)) return 1;
  return 2;
}

export async function readSources(
  project: Project,
  request: typeof fetch = fetch,
): Promise<Snapshot[]> {
  if (project.mode === "resume-only") return [];
  if (!project.consent || !project.sources.length || !project.sources.every(validSource))
    throw new SourceError("Confirm the public repositories first.");
  const cache = new Map<
    string,
    Promise<{ revision: string; tree: FileEntry[]; truncated: boolean }>
  >();
  const results: Snapshot[] = [];
  const maxFiles = Math.floor(40 / project.sources.length);
  for (const source of project.sources) {
    const { repo, folder } = source;
    const get = async <T>(path: string): Promise<T> => {
      const url = "https://api.github.com/repos/" + repo + "/" + path;
      for (let i = 0; i < 2; i++) {
        const response = await request(url, {
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: { Accept: "application/vnd.github+json", "User-Agent": "AskCV-source-review" },
        });
        if (response.ok) return (await response.json()) as T;
        if (response.status === 429 || response.status === 403)
          throw new SourceError("GitHub limited requests. Retry later.", 429);
        if (response.status < 500)
          throw new SourceError(
            "Check the public GitHub repository and folder, or switch to resume only.",
          );
      }
      throw new SourceError("GitHub is unavailable. Retry later.", 502);
    };
    if (!cache.has(repo))
      cache.set(
        repo,
        (async () => {
          const [head] = await get<{ sha: string }[]>("commits?per_page=1");
          if (!head || !/^[a-f0-9]{40}$/.test(head.sha))
            throw new SourceError("No readable revision.");
          const data = await get<{ tree: FileEntry[]; truncated: boolean }>(
            "git/trees/" + head.sha + "?recursive=1",
          );
          return { revision: head.sha, tree: data.tree, truncated: data.truncated };
        })(),
      );
    const { tree, revision, truncated } = await cache.get(repo)!;
    const entries = tree.filter(
      (f) => f.type === "blob" && (!folder || f.path.startsWith(folder + "/")),
    );
    const files: Snapshot["files"] = [];
    const limitations = ["Static sample of source files. Code was not run."];
    if (truncated) limitations.push("GitHub returned an incomplete file list.");
    let remaining = Math.floor(262144 / project.sources.length);
    for (const file of entries.filter(eligible).sort((a, b) => rank(a.path) - rank(b.path))) {
      if (files.length >= maxFiles) break;
      if (file.size > remaining) continue;
      remaining -= file.size;
      const data = await get<{ content: string }>("git/blobs/" + file.sha);
      const text = Buffer.from(data.content, "base64").toString("utf8");
      if (text.includes("\0") || /BEGIN .*PRIVATE KEY/.test(text)) continue;
      if (
        text.split(/\r?\n/).some((line) => line.length > 400) &&
        !limitations.some((l) => l.includes("truncated"))
      )
        limitations.push("Long lines were truncated in this sample.");
      const lines = text
        .split(/\r?\n/)
        .map((line) =>
          /(?:secret|token|passw(?:or)?d|api[_-]?key|authorization|connectionstring)\s*['"]?\s*[:=]|(?:gh[pousr]_|github_pat_|sk-|gsk_|AKIA)[\w-]+|:\/\/[^/\s]+:[^/\s]+@|[\w+/=-]{48,}/i.test(
            line,
          )
            ? "[redacted]"
            : redact(line).slice(0, 400),
        );
      files.push({ path: file.path, lines });
    }
    if (!files.length)
      throw new SourceError(
        "No readable source files found. Check the folder or choose resume only.",
      );
    const skipped = entries.length - files.length;
    if (skipped)
      limitations.push(repo + ": " + skipped + " files excluded or outside the sample budget.");
    results.push({ ...source, revision, files, skipped, limitations });
  }
  return results;
}
