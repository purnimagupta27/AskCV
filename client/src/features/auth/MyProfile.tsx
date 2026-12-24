import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { API_URL } from "../../lib/auth-client";
import { useAppSelector } from "../../utils/auth-store";
import styles from "./MyProfile.module.css";

type UserProfile = { id: string; name: string; email: string; image: string | null };

export function MyProfile() {
  const { user, status } = useAppSelector(state => state.auth);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetch(API_URL + "/api/me", { credentials: "include", cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error("Profile request failed");
        return response.json() as Promise<{ user: UserProfile }>;
      })
      .then(data => { if (active) setProfile(data.user); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [user]);

  if (status === "loading") return <main className={styles.page}><p>Loading your profile…</p></main>;
  if (!user) return <Navigate to="/" replace />;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className={styles.brand} to="/interview">AskCV.</Link>
        <Link className={styles.back} to="/interview">Back to interview prep</Link>
      </header>
      <section className={styles.card} aria-labelledby="profile-title">
        <p className={styles.eyebrow}>ACCOUNT</p>
        <h1 id="profile-title">Your profile</h1>
        {failed ? <p role="alert">We couldn’t load your profile. Refresh the page to try again.</p> :
          !profile ? <p aria-live="polite">Loading profile…</p> : (
            <>
              <div className={styles.identity}>
                {profile.image
                  ? <img className={styles.avatar} src={profile.image} alt="" referrerPolicy="no-referrer" />
                  : <span className={styles.avatar} aria-hidden="true">{Array.from(profile.name || profile.email)[0]?.toUpperCase()}</span>}
                <div><h2>{profile.name || "Name not provided"}</h2><p>{profile.email}</p></div>
              </div>
              <dl className={styles.details}>
                <div><dt>Name</dt><dd>{profile.name || "Not provided"}</dd></div>
                <div><dt>Email</dt><dd>{profile.email}</dd></div>
                <div><dt>Account ID</dt><dd>{profile.id}</dd></div>
              </dl>
            </>
          )}
      </section>
    </main>
  );
}
