import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { API_URL } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import { ProfileMenu } from "./components/ProfileMenu";
import { SignOutButton } from "./components/SignOutButton";
import styles from "./MyProfile.module.css";
import { AISettings } from "./AISettings";

type UserProfile = { name: string; email: string; image: string | null };

export function MyProfile() {
  const { user, status } = useAppSelector((state) => state.auth);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [failedImage, setFailedImage] = useState<string>();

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
      <div className={styles.page}>
        <title>Your profile | AskCV</title>
        <main className={styles.main} role="status">
          <div className={styles.skeletonCard} aria-label="Loading your profile" />
        </main>
      </div>
    );
  }
  if (!user) return <Navigate to="/" replace />;

  const displayName = profile?.name.trim() || "";
  const photo = profile?.image?.trim();
  const initial = Array.from(displayName || profile?.email || "")[0]?.toUpperCase();

  return (
    <div className={styles.page}>
      <title>Your profile | AskCV</title>

      <header className={styles.topbar}>
        <Link className={styles.brand} to="/interview">AskCV.</Link>
        <nav className={styles.nav} aria-label="Main">
          <Link className={styles.navLink} to="/interview">New report</Link>
          <Link className={styles.navLink} to="/interview/reports">My Reports</Link>
          <ProfileMenu key={user.id} user={user} />
        </nav>
      </header>

      <main className={styles.main}>
        <div className={styles.content}>
          <div className={styles.pageHeader}>
            <p className={styles.eyebrow}>Account</p>
            <h1 id="profile-title" className={styles.title}>Your profile.</h1>
            <p className={styles.subtitle}>View your AskCV account details signed in with Google.</p>
          </div>

          <section className={styles.card} aria-labelledby="profile-title">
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
              <div className={styles.loadingState} aria-live="polite">
                <div className={styles.skeletonIdentity} aria-hidden="true">
                  <span className={styles.skeletonAvatar} />
                  <div className={styles.skeletonText}>
                    <span className={styles.skeletonLineWide} />
                    <span className={styles.skeletonLine} />
                  </div>
                </div>
                <div className={styles.skeletonRow} aria-hidden="true" />
                <div className={styles.skeletonRow} aria-hidden="true" />
              </div>
            ) : (
              <>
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
                    <h2>{displayName || "Name not provided"}</h2>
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

                <div className={styles.cardFooter}>
                  <div className={styles.footerLinks}>
                    <Link className={styles.primaryButton} to="/interview/reports">My Reports</Link>
                    <Link className={styles.secondaryButton} to="/interview">New report</Link>
                  </div>
                  <SignOutButton className={styles.signOutButton} />
                </div>
              </>
            )}
          </section>
          <AISettings />
        </div>
      </main>
    </div>
  );
}
