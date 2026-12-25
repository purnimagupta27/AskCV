import { useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import styles from "./ErrorDialog.module.css";

type Props = {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const popup = dialog.current!;
    popup.showModal();
    cancel.current?.focus();
    return () => popup.close();
  }, []);

  return createPortal(
    <dialog ref={dialog} className={styles.popup} role="alertdialog"
      aria-labelledby={id} aria-describedby={id + "-description"}
      onCancel={event => { event.preventDefault(); onCancel(); }}
      onClick={event => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className={styles.content}>
        <h2 id={id}>{title}</h2>
        <p id={id + "-description"}>{message}</p>
        <div className={styles.actions}>
          <button ref={cancel} type="button" onClick={onCancel}>Cancel</button>
          <button type="button" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
