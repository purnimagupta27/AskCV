import { useState } from "react";
import { authClient } from "../../../lib/auth-client";
import { ErrorDialog } from "../../../components/ErrorDialog";

export function SignOutButton({ className }: { className: string }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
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
      <button className={className} disabled={busy} onClick={signOut}>
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {failed && <ErrorDialog title="Sign-out failed"
        messages={["Check your connection and try again."]}
        onDismiss={() => setFailed(false)} retry={{ label: "Try again", run: signOut }} />}
    </div>
  );
}
