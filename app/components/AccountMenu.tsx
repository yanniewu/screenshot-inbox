"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./AccountMenu.module.css";

type AccountMenuProps = {
  name?: string | null;
  email?: string | null;
  onSignOut: () => void | Promise<void>;
};

export default function AccountMenu({ name, email, onSignOut }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerId = useId();

  const initial = (name || email || "?").trim().charAt(0).toUpperCase();

  function closeDrawer() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  // While the drawer is open: lock page scroll, focus the close button,
  // and close on Escape.
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      await onSignOut();
    } catch (error) {
      console.error("Sign out failed:", error);
    } finally {
      setSigningOut(false);
      setOpen(false);
    }
  }

  return (
    <div className={styles.container}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={drawerId}
        onClick={() => setOpen(true)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="18" x2="20" y2="18" />
        </svg>
      </button>

      <div
        className={`${styles.overlay} ${open ? styles.overlayOpen : ""}`}
        onClick={closeDrawer}
        aria-hidden="true"
      />

      <div
        id={drawerId}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!open}
        className={`${styles.drawer} ${open ? styles.drawerOpen : ""}`}
      >
        <div className={styles.drawerHeader}>
          <div className={styles.brand}>
            <span className={styles.brandMark}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M22 12h-6l-2 3h-4l-2-3H2" />
                <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
              </svg>
            </span>
            <span className={styles.brandName}>Screenshot Inbox</span>
          </div>

          <button
            ref={closeRef}
            type="button"
            className={styles.closeButton}
            aria-label="Close menu"
            onClick={closeDrawer}
          >
            ×
          </button>
        </div>

        {(name || email) && (
          <div className={styles.account}>
            <span className={styles.avatar} aria-hidden="true">
              {initial}
            </span>
            <div className={styles.accountText}>
              {name && <p className={styles.accountName}>{name}</p>}
              {email && <p className={styles.accountEmail}>{email}</p>}
            </div>
          </div>
        )}

        <div className={styles.drawerFooter}>
          <button
            type="button"
            className={styles.signOutButton}
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            {signingOut ? "Signing out..." : "Sign out"}
          </button>
        </div>
      </div>
    </div>
  );
}