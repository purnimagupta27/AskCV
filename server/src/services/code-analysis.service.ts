import { createHash } from "node:crypto";
import type { GitFile, PublicSnapshot } from "./github.service.js";
import type { CodeChunk } from "./rag.types.js";

const MAX_FILES = 12;
const MAX_CHUNKS = 48;
const CHUNK_CHARS = 650;

export function pointId(value: string): string {
  const hex = createHash("sha256").update(value).digest("hex").slice(0, 32);
  return hex.replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
}

function priority(path: string) {
  if (/\/(controllers?|routes?|models?|schemas?|middlewares?|services?)\//i.test("/" + path)) return 3;
  if (/\/(src|app)\//i.test("/" + path)) return 2;
  return 1;
}

export function selectFiles(files: GitFile[]): GitFile[] {
  // Stable selection makes the index reusable across candidates and job descriptions.
  return [...files].sort((a, b) => priority(b.path) - priority(a.path) ||
    a.path.localeCompare(b.path)).slice(0, MAX_FILES);
}

export function chunkFile(snapshot: PublicSnapshot, file: GitFile, text: string): CodeChunk[] {
  // Skip files with recognizable credential material. This is a precaution,
  // not a comprehensive secret scanner.
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}|\b(?:AKIA|ASIA)[A-Z0-9]{16}|\b(?:password|api[_-]?key|secret|token)\s*[:=]\s*["'][^"'\r\n]{8,}["']/i.test(text)) return [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const result: CodeChunk[] = [];
  for (let start = 0; start < lines.length && result.length < 8;) {
    let end = start;
    let length = 0;
    while (end < lines.length && end - start < 20 &&
      length + lines[end]!.length + 1 <= CHUNK_CHARS) {
      length += lines[end]!.length + 1;
      end++;
    }
    if (end === start) { start++; continue; } // Skip minified/oversized lines.
    const code = lines.slice(start, end).join("\n").trimEnd();
    if (code.trim().length >= 40) {
      result.push({
        id: pointId([snapshot.repository, snapshot.commit, file.path, start + 1, end].join("\n")),
        repository: snapshot.repository, commit: snapshot.commit, path: file.path,
        startLine: start + 1, endLine: end, code,
      });
    }
    if (end === lines.length) break;
    start = Math.max(start + 1, end - (end - start > 5 ? 2 : 0));
  }
  return result;
}

export function roundRobin<T>(groups: T[][], max: number): T[] {
  const result: T[] = [];
  for (let i = 0; result.length < max; i++) {
    let added = false;
    for (const group of groups) {
      if (i < group.length) { result.push(group[i]!); added = true; }
      if (result.length === max) break;
    }
    if (!added) break;
  }
  return result;
}

export function indexChunks(groups: CodeChunk[][]): CodeChunk[] {
  return roundRobin(groups, MAX_CHUNKS);
}

export function limitContext(groups: CodeChunk[][]): CodeChunk[] {
  // Bound the serialized code context across all repositories (not per project).
  const result: CodeChunk[] = [];
  for (const chunk of roundRobin(groups, 6)) {
    if (JSON.stringify([...result, chunk]).length <= 2800) result.push(chunk);
  }
  return result;
}
