import Link from "next/link";
import type { ReactNode } from "react";

// TODO: replace with a real address you check. It appears on both pages.
export const CONTACT_EMAIL = "yannie.leewu@gmail.com";
export const APP_NAME = "Screenshot Inbox";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] rounded-sm";

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-[680px] px-6 pb-24 pt-10 sm:pt-16">
      <nav className="mb-12 flex items-center justify-between border-b border-[var(--line)] pb-4 text-[13px]">
        <Link
          href="/"
          className={`font-medium text-[var(--text)] ${focusRing}`}
        >
          {APP_NAME}
        </Link>
        <div className="flex gap-4 text-[var(--text-3)]">
          <Link
            href="/privacy"
            className={`hover:text-[var(--text)] ${focusRing}`}
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className={`hover:text-[var(--text)] ${focusRing}`}
          >
            Terms
          </Link>
        </div>
      </nav>

      <h1 className="m-0 text-[28px] font-medium leading-8 tracking-[-0.01em] text-[var(--text)]">
        {title}
      </h1>
      <p className="mt-2 text-[13px] leading-5 text-[var(--text-3)]">
        Last updated {updated}
      </p>

      <div className="mt-10 flex flex-col gap-10">{children}</div>
    </main>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="m-0 text-[17px] font-medium leading-6 text-[var(--text)]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function P({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-[15px] leading-6 text-[var(--text-2)]">
      {children}
    </p>
  );
}

export function UL({ children }: { children: ReactNode }) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-[15px] leading-6 text-[var(--text-2)]">
      {children}
    </ul>
  );
}

export function Email() {
  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className={`text-[var(--text)] underline decoration-[var(--line-strong)] underline-offset-2 hover:decoration-[var(--text)] ${focusRing}`}
    >
      {CONTACT_EMAIL}
    </a>
  );
}