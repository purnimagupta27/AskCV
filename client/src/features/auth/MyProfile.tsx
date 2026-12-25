import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { API_URL } from "../../lib/auth-client";
import { useTheme } from "../../lib/theme";
import { ThemeToggle } from "../../components/ThemeToggle";
import { useAppSelector } from "../../utils/auth-store";
import { AISettings } from "./AISettings";
import { SignOutButton } from "./components/SignOutButton";
import styles from "./MyProfile.module.css";

type UserProfile = { name: string; email: string; image: string | null };
type SettingsTab = "ai" | "profile";

export function MyProfile() {
  const navigate = useNavigate();
  const { user, status } = useAppSelector((state) => state.auth);
  const [tab, setTab] = useState<SettingsTab>("ai");
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failedImage, setFailedImage] = useState<string>();
  const { isLight } = useTheme();

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(API_URL + "/api/me", { credentials: "include", cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Profile request failed");
        return response.json() as Promise<{ user: UserProfile }>;
      })
      .then((data) => {
        if (active) setProfile(data.user);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [user, attempt]);

  if (status === "loading") {
    return (
      <div className={styles.page} data-light={isLight}>
        <title>Settings | AskCV</title>
        <div className={styles.loadingPage} role="status">Loading settings…</div>
      </div>
    );
  }
  if (!user) return <Navigate to="/" replace />;

  const displayName = profile?.name.trim() || "";
  const photo = profile?.image?.trim();
  const initial = Array.from(displayName || profile?.email || user.email)[0]?.toUpperCase();

  return (
    <div className={styles.page} data-light={isLight}>
      <title>Settings | AskCV</title>

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <div className={styles.headerLeft}>
            <Link className={styles.brand} to="/interview">AskCV.</Link>
            <span className={styles.headerDivider} aria-hidden="true" />
            <h1 className={styles.headerTitle}>Settings</h1>
          </div>
          <div className={styles.headerActions}>
            <ThemeToggle />
            <button
              type="button"
              className={styles.closeButton}
              aria-label="Close settings"
              title="Go back"
              onClick={() => {
                if (window.history.length > 1) navigate(-1);
                else navigate("/interview", { replace: true });
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <div className={styles.shell}>
        <aside className={styles.sidebar} aria-label="Settings navigation">
          <nav className={styles.navGroup}>
            <button
              type="button"
              className={styles.navItem}
              aria-current={tab === "ai" ? "page" : undefined}
              onClick={() => setTab("ai")}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="8" cy="15" r="4" />
                <path d="m10.85 12.15 8.15-8.15M16 7l3 3M13.5 9.5l2.5 2.5" />
              </svg>
              <span>AI Settings</span>
            </button>

            <button
              type="button"
              className={styles.navItem}
              aria-current={tab === "profile" ? "page" : undefined}
              onClick={() => setTab("profile")}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M5 20a7 7 0 0 1 14 0" />
              </svg>
              <span>Profile</span>
            </button>
          </nav>

          <div className={styles.sidebarDivider} role="separator" />

          <div className={styles.signOutWrap}>
            <SignOutButton className={styles.signOutItem} />
          </div>
        </aside>

        <main className={styles.content}>
          {tab === "ai" ? (
            <AISettings />
          ) : (
            <section className={styles.profileSection} aria-labelledby="profile-section-title">
              <div className={styles.sectionHeader}>
                <p className={styles.eyebrow}>Profile</p>
                <h2 id="profile-section-title">Your account details.</h2>
                <p>Signed in to AskCV with your Google account.</p>
              </div>

              {failed ? (
                <div className={styles.errorBox} role="alert">
                  <p>We couldn’t load your profile. Please try again.</p>
                  <button
                    type="button"
                    className={styles.retryButton}
                    onClick={() => {
                      setFailed(false);
                      setProfile(null);
                      setAttempt((value) => value + 1);
                    }}
                  >
                    Try again
                  </button>
                </div>
              ) : !profile ? (
                <div className={styles.profileCard} aria-live="polite">
                  <div className={styles.skeletonIdentity} aria-hidden="true">
                    <span className={styles.skeletonAvatar} />
                    <div className={styles.skeletonCopy}>
                      <span className={styles.skeletonLineWide} />
                      <span className={styles.skeletonLine} />
                    </div>
                  </div>
                  <div className={styles.skeletonRow} aria-hidden="true" />
                  <div className={styles.skeletonRow} aria-hidden="true" />
                </div>
              ) : (
                <div className={styles.profileCard}>
                  <div className={styles.identity}>
                    {photo && photo !== failedImage ? (
                      <img
                        className={styles.avatar}
                        src={photo}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImage(photo)}
                      />
                    ) : (
                      <span className={styles.avatar} aria-hidden="true">{initial}</span>
                    )}
                    <div className={styles.identityCopy}>
                      <h3>{displayName || "Name not provided"}</h3>
                      <p>{profile.email}</p>
                    </div>
                    <span className={styles.providerBadge}>Google</span>
                  </div>

                  <dl className={styles.details}>
                    <div className={styles.detailRow}>
                      <dt>Name</dt>
                      <dd>{displayName || "Not provided"}</dd>
                    </div>
                    <div className={styles.detailRow}>
                      <dt>Email</dt>
                      <dd>{profile.email}</dd>
                    </div>
                  </dl>

                  <div className={styles.profileFooter}>
                    <Link className={styles.primaryLink} to="/interview/reports">My Reports</Link>
                    <Link className={styles.secondaryLink} to="/interview">New report</Link>
                  </div>
                </div>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
