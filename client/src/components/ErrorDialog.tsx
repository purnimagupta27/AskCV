import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import styles from "./ErrorDialog.module.css";

type Props = {
  title: string;
  messages: string[];
  onDismiss: () => void;
  dismissLabel?: string;
  retry?: { label: string; run: () => void };
};

export function ErrorDialog({ title, messages, onDismiss, dismissLabel = "Close", retry }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const popup = dialog.current!;
    popup.showModal();
    return () => popup.close();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  return createPortal(
    <dialog ref={dialog} className={styles.popup} role="alertdialog"
      aria-labelledby={id} aria-describedby={id + "-details"}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onClick={event => { if (event.target === event.currentTarget) dismiss(); }}>
      <div className={styles.content}>
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
          <circle cx="20" cy="20" r="20" fill="#ffebe5" />
          <path d="M20 11v11m0 5v1" stroke="#ae361e" strokeWidth="3" strokeLinecap="round" />
        </svg>
        <h2 id={id}>{title}</h2>
        <div id={id + "-details"}>
          {messages.length === 1 ? <p>{messages[0]}</p> : (
            <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
          )}
        </div>
        <div className={styles.actions}>
          <button type="button" onClick={dismiss}>{dismissLabel}</button>
          {retry && <button type="button" onClick={retry.run}>{retry.label}</button>}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
