"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { getPasswordError, passwordRules } from "@/lib/password";
import styles from "./AuthScreen.module.css";
import Link from "next/link";

type Mode = "signin" | "signup";

function InboxIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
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
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const isSignUp = mode === "signup";
  const busy = submitting || googleLoading;

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setError("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setError("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (isSignUp && !trimmedName) {
      setError("Please enter your name.");
      return;
    }

    if (!/^\S+@\S+\.\S+$/.test(trimmedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (isSignUp) {
      const passwordError = getPasswordError(password);
      if (passwordError) {
        setError(passwordError);
        return;
      }

      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    } else if (!password) {
      setError("Please enter your password.");
      return;
    }

    setSubmitting(true);

    try {
      const result = isSignUp
        ? await authClient.signUp.email({
            name: trimmedName,
            email: trimmedEmail,
            password,
          })
        : await authClient.signIn.email({
            email: trimmedEmail,
            password,
          });

      if (result.error) {
        setError(
          result.error.message ||
            (isSignUp
              ? "Could not create your account. Please try again."
              : "Invalid email or password.")
        );
      }
      // On success the session updates and the dashboard replaces this screen.
    } catch (submitError) {
      console.error("Authentication failed:", submitError);
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogle() {
    if (busy) return;

    setError("");
    setGoogleLoading(true);

    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: "/",
      });

      if (result?.error) {
        setError(
          result.error.message || "Could not start Google sign-in. Please try again."
        );
        setGoogleLoading(false);
      }
      // On success the browser is redirected to Google.
    } catch (googleError) {
      console.error("Google sign-in failed:", googleError);
      setError("Could not start Google sign-in. Please try again.");
      setGoogleLoading(false);
    }
  }

  return (
    <main className={styles.page}>
                  <aside className={styles.brandPanel}>
        <div className={styles.brandInner}>
          <div className={styles.brandLogo}>
            <span className={styles.brandMark}>
              <InboxIcon />
            </span>
            <span className={styles.brandName}>Screenshot Inbox</span>
          </div>

          <div className={styles.brandCopy}>
            <h2 className={styles.brandHeadline}>
              Search through your screenshots in seconds.
            </h2>
            {<p className={styles.brandSubhead}>
              
            </p> }

            <p className={styles.brandSubhead}>
              Check out this demo account:
              <br />Username: exampleuser@gmail.com
              <br />Password: Password123.
            </p>
          </div>
                <nav className={styles.brandLegal} aria-label="Legal">
            <Link href="/privacy" className={styles.legalLink}>
              Privacy
            </Link>
            <Link href="/terms" className={styles.legalLink}>
               Terms
            </Link>
          </nav>
          
        </div>
      </aside>

      <section className={styles.formPanel}>
        <div className={styles.card}>
          <div className={styles.mobileLogo}>
            <span className={styles.mobileMark}>
              <InboxIcon size={20} />
            </span>
            <span className={styles.mobileName}>Screenshot Inbox</span>
          </div>

          <div className={styles.tabs} role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignUp}
              className={`${styles.tab} ${!isSignUp ? styles.tabActive : ""}`}
              onClick={() => switchMode("signin")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignUp}
              className={`${styles.tab} ${isSignUp ? styles.tabActive : ""}`}
              onClick={() => switchMode("signup")}
            >
              Create account
            </button>
          </div>

          <h1 className={styles.title}>
            {isSignUp ? "Create your account" : "Welcome back"}
          </h1>

          <button
            type="button"
            className={styles.googleButton}
            onClick={handleGoogle}
            disabled={busy}
          >
            <GoogleIcon />
            {googleLoading ? "Redirecting..." : "Continue with Google"}
          </button>

          <div className={styles.divider}>
            <span>or continue with email</span>
          </div>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            {isSignUp && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="auth-name">
                  Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  className={styles.input}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  placeholder="Your name"
                  disabled={busy}
                />
              </div>
            )}

            <div className={styles.field}>
              <label className={styles.label} htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                className={styles.input}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                placeholder="you@example.com"
                disabled={busy}
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="auth-password">
                Password
              </label>
              <div className={styles.passwordWrapper}>
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  className={`${styles.input} ${styles.passwordInput}`}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  placeholder={isSignUp ? "Create a password" : "Your password"}
                  disabled={busy}
                />
                <button
                  type="button"
                  className={styles.toggle}
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>

              {isSignUp && (
                <ul className={styles.rules} aria-label="Password requirements">
                  {passwordRules.map((rule) => {
                    const met = rule.test(password);
                    return (
                      <li
                        key={rule.id}
                        className={`${styles.rule} ${met ? styles.ruleMet : ""}`}
                      >
                        <span className={styles.ruleIcon} aria-hidden="true">
                          {met ? "✓" : "○"}
                        </span>
                        {rule.label}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {isSignUp && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor="auth-confirm">
                  Confirm password
                </label>
                <input
                  id="auth-confirm"
                  type={showPassword ? "text" : "password"}
                  className={styles.input}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  disabled={busy}
                />
              </div>
            )}

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}

            <button type="submit" className={styles.submitButton} disabled={busy}>
              {submitting
                ? isSignUp
                  ? "Creating account..."
                  : "Signing in..."
                : isSignUp
                  ? "Create account"
                  : "Sign in"}
            </button>
          </form>

          <p className={styles.switchText}>
            {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
            <button
              type="button"
              className={styles.switchLink}
              onClick={() => switchMode(isSignUp ? "signin" : "signup")}
            >
              {isSignUp ? "Sign in" : "Create one"}
            </button>
          </p>

                    <nav className={styles.cardLegal} aria-label="Legal">
            <Link href="/privacy" className={styles.legalLink}>
              Privacy
            </Link>
            <Link href="/terms" className={styles.legalLink}>
              Terms
            </Link>
          </nav>
          
        </div>
      </section>
    </main>
  );
}