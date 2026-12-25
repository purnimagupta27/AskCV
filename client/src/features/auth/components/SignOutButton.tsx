import { useState } from "react";
import { authClient } from "../../../lib/auth-client";
import { ErrorDialog } from "../../../components/ErrorDialog";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { clearInterviewDrafts } from "../../interview/useInterviewDraft";

export function SignOutButton({ className }: { className: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function signOut() {
    if (busy) return;
    setConfirming(false);
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
        clearInterviewDrafts();
        window.location.replace("/");
        return;
      }
    } catch {
      // Network failures and rejected sign-outs can both be retried here.
    }
    setBusy(false);
    setFailed(true);
  }

  return (
    <div>
      <button type="button" className={className} disabled={busy} onClick={() => setConfirming(true)}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {confirming && <ConfirmDialog title="Sign out?"
        message="Are you sure you want to sign out of AskCV?"
        confirmLabel="Sign out" onCancel={() => setConfirming(false)}
        onConfirm={() => void signOut()} />}
      {failed && <ErrorDialog title="Sign-out failed"
        messages={["Check your connection and try again."]}
        onDismiss={() => setFailed(false)} retry={{ label: "Try again", run: signOut }} />}
    </div>
  );
}
