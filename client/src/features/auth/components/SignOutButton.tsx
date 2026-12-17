import { useState } from "react";
import { authClient } from "../../../lib/auth-client";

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
      {failed && <p role="alert">Sign-out failed. Please try again.</p>}
    </div>
  );
}
