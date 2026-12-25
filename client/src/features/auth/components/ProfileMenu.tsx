import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import type { RootState } from "../../../utils/auth-store";
import { SignOutButton } from "./SignOutButton";
import styles from "./ProfileMenu.module.css";

type Profile = NonNullable<RootState["auth"]["user"]>;

export function ProfileMenu({ user }: { user: Profile }) {
  const [open, setOpen] = useState(false);
  const [failedImage, setFailedImage] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const name = user.name.trim();
  const initial = Array.from(name || user.email)[0]?.toUpperCase();
  const photo = user.image?.trim();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  return (
    <div className={styles.profile} ref={root} onKeyDown={event => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button type="button" ref={trigger} aria-label="Account menu" aria-expanded={open}
        aria-controls={id} className={styles.avatar} onClick={() => setOpen(value => !value)}>
        {photo && photo !== failedImage
          ? <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setFailedImage(photo)} />
          : initial}
      </button>
      <div className={styles.panel} id={id} hidden={!open}>
        <div className={styles.info}>
          {name && <strong>{name}</strong>}
          <span>{user.email}</span>
        </div>
        <div className={styles.actions}>
          <Link to="/me" className={styles.menuItem} onClick={() => setOpen(false)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M5 20a7 7 0 0 1 14 0" />
            </svg>
            <span>Profile and AI settings</span>
          </Link>
        </div>
        <div className={styles.footer}>
          <SignOutButton className={styles.signOut} />
        </div>
      </div>
    </div>
  );
}
