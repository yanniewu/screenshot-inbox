import type { Metadata } from "next";
import {
  APP_NAME,
  Email,
  LegalPage,
  P,
  Section,
  UL,
} from "../components/LegalPage";

export const metadata: Metadata = {
  title: `Privacy Policy – ${APP_NAME}`,
  description: `How ${APP_NAME} collects, uses, and protects your information.`,
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 17, 2026">
      <Section title="Overview">
        <P>
          {APP_NAME} lets you upload screenshots, uses AI to describe and
          categorize them, and makes them searchable. This policy explains what
          we collect, why, and the choices you have. We don’t sell your
          information and we don’t use it for advertising.
        </P>
      </Section>

      <Section title="Information we collect">
        <P>
          <strong className="font-medium text-[var(--text)]">
            Account information.
          </strong>{" "}
          When you sign up, we store your name and email address. If you sign in
          with Google, we also receive your Google profile picture and the
          sign-in tokens Google issues to us. If you sign up with email and
          password, we store a hashed version of your password, never the
          password itself.
        </P>
        <P>
          <strong className="font-medium text-[var(--text)]">
            Your screenshots.
          </strong>{" "}
          We store the images you upload, along with a file fingerprint (a
          SHA-256 hash) used to detect exact duplicates, and the details our AI
          generates for each image: a title, description, category, intent, and
          a numeric embedding used for search.
        </P>
        <P>
          <strong className="font-medium text-[var(--text)]">
            Session information.
          </strong>{" "}
          When you sign in, we record a session token, your IP address, and your
          browser’s user agent so we can keep you signed in and protect your
          account.
        </P>
        <P>
          Screenshots can capture anything on your screen, including names,
          messages, and account details. Please don’t upload images containing
          information, such as passwords or financial details, that you aren’t
          comfortable having processed as described below.
        </P>
      </Section>

      <Section title="How we use your information">
        <UL>
          <li>To create your account and keep you signed in.</li>
          <li>To store your screenshots and show them only in your account.</li>
          <li>
            To analyze each screenshot, generate its metadata, and power search
            by meaning.
          </li>
          <li>To detect duplicate uploads.</li>
          <li>To secure the service and prevent abuse.</li>
        </UL>
      </Section>

      <Section title="Who processes your data">
        <P>We rely on a few service providers to run {APP_NAME}:</P>
        <UL>
          <li>
            <strong className="font-medium text-[var(--text)]">Vercel</strong>{" "}
            hosts the app and stores your uploaded images (Vercel Blob).
          </li>
          <li>
            <strong className="font-medium text-[var(--text)]">Google</strong>{" "}
            provides Sign in with Google. Google’s Gemini API also receives your
            screenshots and the text generated from them so they can be analyzed
            and embedded for search. Google’s own terms and privacy policy
            govern how it handles that data.
          </li>
          <li>
            <strong className="font-medium text-[var(--text)]">
              A hosted PostgreSQL database
            </strong>{" "}
            stores your account details, screenshot records, and embeddings.
          </li>
        </UL>
        <P>
          We may also disclose information if the law requires it. We don’t
          sell or rent your personal information.
        </P>
      </Section>

      <Section title="Google user data">
        <P>
          If you sign in with Google, {APP_NAME} accesses only your name, email
          address, and profile picture. We use them to create and identify your
          account. We don’t use Google user data for advertising, and we don’t
          share it with anyone except the providers listed above as needed to
          operate the service.
        </P>
      </Section>

      <Section title="Cookies">
        <P>
          We use a cookie to keep you signed in. We don’t use advertising or
          cross-site tracking cookies. Our hosting provider may keep standard
          server logs, such as IP addresses and request times, for security and
          reliability.
        </P>
      </Section>

      <Section title="Retention and deletion">
        <P>
          We keep your account and screenshots until you delete them. When you
          delete a screenshot in the app, we remove its record and try to delete
          the stored image file. To delete your whole account along with all of
          your screenshots, email <Email />. We’ll complete the request within
          30 days.
        </P>
        <P>
          You can also email us to ask for a copy of your information or to
          correct it.
        </P>
      </Section>

      <Section title="Security">
        <P>
          We use reasonable measures to protect your information, including
          encrypted connections and hashed passwords. No service is perfectly
          secure, so we can’t guarantee absolute security.
        </P>
      </Section>

      <Section title="Children">
        <P>
          {APP_NAME} isn’t intended for children under 13, and we don’t
          knowingly collect information from them. If you believe a child has
          given us information, email us and we’ll delete it.
        </P>
      </Section>

      <Section title="Changes to this policy">
        <P>
          If we make meaningful changes, we’ll update the date at the top of
          this page and, where appropriate, tell you in the app.
        </P>
      </Section>

      <Section title="Contact">
        <P>
          Questions or requests? Email <Email />.
        </P>
      </Section>
    </LegalPage>
  );
}