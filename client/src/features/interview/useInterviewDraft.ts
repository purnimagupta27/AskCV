import { useSyncExternalStore } from "react";

type Draft = { resume: File | undefined; job: string };
const empty: Draft = { resume: undefined, job: "" };
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function readInterviewDraft(userId: string | undefined): Draft {
  return userId ? drafts.get(userId) ?? empty : empty;
}

export function updateInterviewDraft(userId: string | undefined, change: Partial<Draft>) {
  if (!userId) return;
  drafts.set(userId, { ...readInterviewDraft(userId), ...change });
  listeners.forEach(listener => listener());
}

export function clearInterviewDrafts() {
  drafts.clear();
  listeners.forEach(listener => listener());
}

// Keep the actual File in memory across route changes, scoped to its owner.
// A full page reload or successful sign-out clears the draft.
export function useInterviewDraft(userId: string | undefined) {
  const draft = useSyncExternalStore(subscribe, () => readInterviewDraft(userId), () => empty);
  return {
    ...draft,
    setResume: (resume: File | undefined) => updateInterviewDraft(userId, { resume }),
    setJob: (job: string) => updateInterviewDraft(userId, { job }),
  };
}
