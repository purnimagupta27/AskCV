import { Button } from "@base-ui/react/button";

export function GoogleSignInButton({
  loading,
  onClick,
}: {
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      className="google-button"
      onClick={onClick}
      disabled={loading}
      focusableWhenDisabled
      aria-busy={loading}
      aria-labelledby="google-button-label"
    >
      {loading ? (
        <span className="spinner" aria-hidden="true" />
      ) : (
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M43.6 24.5c0-1.5-.1-2.9-.4-4.3H24v8.1h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15.1Z"
          />
          <path
            fill="#34A853"
            d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20.4 20.4 0 0 0 24 44Z"
          />
          <path
            fill="#FBBC05"
            d="M12.6 27.5a12.2 12.2 0 0 1 0-7V15.2H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z"
          />
          <path
            fill="#EA4335"
            d="M24 12.1c3 0 5.6 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.2l6.8 5.3A12.1 12.1 0 0 1 24 12.1Z"
          />
        </svg>
      )}
      <span id="google-button-label">
        {loading ? "Connecting to Google…" : "Continue with Google"}
      </span>
      {!loading && (
        <span className="button-arrow" aria-hidden="true">
          ↗
        </span>
      )}
    </Button>
  );
}
