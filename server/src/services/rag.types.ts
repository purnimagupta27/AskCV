export type RepositoryStatus = {
  repository: string;
  status: "indexed" | "cached" | "unavailable";
};

export type CodeChunk = {
  id: string;
  repository: string;
  commit: string;
  path: string;
  startLine: number;
  endLine: number;
  code: string;
};

export type CodeContext = {
  repositories: RepositoryStatus[];
  chunks: CodeChunk[];
};

export type CodeSource = Omit<CodeChunk, "code" | "id">;

export type CodeAnalysis = {
  repositories: RepositoryStatus[];
  retrievedChunks: number;
  usedChunks: number;
};
