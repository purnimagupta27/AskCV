import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "@base-ui/react/button";
import { authClient } from "../../../lib/auth-client";
import { useAppSelector } from "../../../utils/auth-store";
import { AuthLayout } from "../components/AuthLayout";
import { GoogleSignInButton } from "../components/GoogleSignInButton";

export default function Auth() {
  const { user, status } = useAppSelector((state) => state.auth);
  const sessionError = status === "error";
  const { refetch } = authClient.useSession();
  const [searchParams, setSearchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const callbackError = searchParams.has("error")
    ? "Google sign-in wasn’t completed. Please try again."
    : "";
  const visibleError =
    error ||
    callbackError ||
    (sessionError
      ? "We couldn’t connect to AskCV. Please try again in a moment."
      : "");

  async function signIn() {
    if (busy) return;
    setBusy(true);
    setError("");
    setSearchParams({}, { replace: true });
    try {
      const { data, error: signInError } = await authClient.signIn.social({
        provider: "google",
        callbackURL: `${window.location.origin}/interview`,
        errorCallbackURL: `${window.location.origin}/auth`,
        disableRedirect: true,
      });
      if (signInError || !data?.url) {
        setError("We couldn’t start Google sign-in. Please try again.");
        setBusy(false);
        return;
      }
      window.location.assign(data.url);
    } catch {
      setError("We couldn’t connect. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      const { error: signOutError } = await authClient.signOut();
      if (signOutError) {
        setError("We couldn’t sign you out. Please try again.");
      } else {
        await refetch();
      }
    } catch {
      setError("We couldn’t connect. Please try signing out again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="welcome-mark" aria-hidden="true">
        ✳
      </div>
      {status === "loading" ? (
        <div className="session-loading" role="status">
          <span className="spinner" /> Checking your session…
        </div>
      ) : user ? (
        <>
          <p className="eyebrow signin-eyebrow">YOU’RE IN</p>
          <h2>
            Welcome, {user.name.split(" ")[0] || "friend"}
            <span className="heading-dot">.</span>
          </h2>
          <p className="signin-description">
            Your next chapter is taking shape.
            <br />
            You’re signed in to AskCV.
          </p>
          <div className="account-card">
            <span className="account-avatar" aria-hidden="true">
              {user.name.charAt(0).toUpperCase() || "A"}
            </span>
            <div>
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
            <span className="account-check" aria-label="Signed in">
              ✓
            </span>
          </div>
          <Link className="signout-button" style={{ marginBottom: 10 }} to="/interview">
            Start interview prep
          </Link>
          <Button
            className="signout-button"
            onClick={signOut}
            disabled={busy}
            focusableWhenDisabled
          >
            {busy ? "Signing out…" : "Sign out"}
          </Button>
        </>
      ) : (
        <>
          <p className="eyebrow signin-eyebrow">LET’S GET YOU READY</p>
          <h2>
            Big things <br />
            start <em>here.</em>
          </h2>
          <p className="signin-description">
            A little practice today.
            <br />A more confident you tomorrow.
          </p>
          <GoogleSignInButton loading={busy} onClick={signIn} />
          <p className="signup-note">
            First time here? We’ll create your account.
          </p>
          <div className="auth-divider" />
          <div className="privacy-note">
            <svg
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="m10 2 6 2.5V10c0 4-6 7-6 7s-6-3-6-7V4.5L10 2Z"
                stroke="currentColor"
                strokeWidth="1.3"
              />
              <path
                d="m7.5 9 1.8 1.8 3.5-3.5"
                stroke="currentColor"
                strokeWidth="1.3"
              />
            </svg>
            <p>
              Sign in securely with Google.
              <br />
              One less password to remember.
            </p>
          </div>
        </>
      )}
      {visibleError && (
        <div className="auth-error" role="alert">
          <p>{visibleError}</p>
          {sessionError && (
            <Button className="retry-button" onClick={() => void refetch()}>
              Retry connection
            </Button>
          )}
        </div>
      )}
    </AuthLayout>
  );
}
