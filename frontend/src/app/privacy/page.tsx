import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage, type LegalSection } from "@/core/components/ui/LegalPage";
import { siteConfig } from "@/core/config/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Finance in Practice collects when you book, download or write a review, why, who processes it and how to have it deleted.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "4 December 2026";

export default function PrivacyPage() {
  const { email, whatsapp } = siteConfig.contact;
  const reach = (
    <>
      WhatsApp <a href={`https://wa.me/${whatsapp.number}`} className="whitespace-nowrap">{whatsapp.display}</a>
      {email && (
        <>
          {" "}
          or email <a href={`mailto:${email}`}>{email}</a>
        </>
      )}
    </>
  );

  const sections: LegalSection[] = [
    {
      heading: "Who we are",
      body: (
        <p>
          {siteConfig.name} is a 1-on-1 finance tutoring service run by {whatsapp.owner} from {siteConfig.delivery.onsiteCity}, United Arab Emirates. We decide
          how the information below is used. You can reach us on {reach}.
        </p>
      ),
    },
    {
      heading: "What we collect and why",
      body: (
        <ul>
          <li>
            <strong>Booking a session:</strong> your name, email, phone number, chosen course and time slot. We use these to hold the session, send the calendar
            invite and contact you about it.
          </li>
          <li>
            <strong>Downloading a free resource:</strong> your email, which resource you asked for and whether you ticked &ldquo;exam tips&rdquo;. We use it to
            send you the file and, only if you opted in, occasional study tips.
          </li>
          <li>
            <strong>Writing a review:</strong> your name and the details you enter (such as city, exam and scores). With your consent we publish them on this
            site after checking them.
          </li>
          <li>
            <strong>Becoming a student:</strong> your name, contact details and session history, so we can schedule lessons and issue invoices and statements.
          </li>
          <li>
            <strong>Using the student portal:</strong> your name, email, phone number, course and exam day, your study goal and study log (time, type of study,
            module, questions attempted and correct, how confident you felt, and your notes), your mock and practice answers, scores and timings, notes and
            flagged questions, the sessions you request, your hours and payments, and the agreements and terms you accept, and a password if you set one (kept only in scrambled form). We use these to run your course and
            track your progress. Each morning your instructor gets an email listing students who have fallen behind their study plan, so we can step in early.
          </li>
          <li>
            <strong>Messages we send you:</strong> session confirmations and reminders, class posts and new mocks, and an evening study reminder on WhatsApp on
            days you have logged no study. You can turn off any of these in your portal under WhatsApp messages. Invoices, receipts and payment reminders always
            go.
          </li>
          <li>
            <strong>Messaging us on WhatsApp:</strong> whatever you choose to send, used only to reply.
          </li>
          <li>
            <strong>Visiting the site:</strong> anonymous page-view statistics (pages visited, referring site, country, device type). If you accept cookies,
            Google Analytics also counts visits and how pages are used.
          </li>
        </ul>
      ),
    },
    {
      heading: "Cookies",
      body: (
        <p>
          The public site sets no advertising cookies. Google Analytics cookies are set only if you press Accept on the cookie banner; press Cookies at the
          bottom of any page to change your choice. Vercel analytics are cookieless. Signing in to the student portal, or to the admin area we use, sets a
          cookie that keeps you signed in. Some portal settings (your colour choice and the study timer) are kept only in your browser and are never sent to us.
        </p>
      ),
    },
    {
      heading: "Who processes it for us",
      body: (
        <>
          <p>We never sell your data. A few services store or handle it on our behalf, only to run this site:</p>
          <ul>
            <li>Vercel: website hosting and anonymous analytics</li>
            <li>Google: website analytics (only if you accept cookies), Sign in with Google, and Google Classroom for class material</li>
            <li>Neon: our database</li>
            <li>Cal.com: booking calendar and invites</li>
            <li>Zoom: online sessions</li>
            <li>Resend: sending emails</li>
            <li>Meta (WhatsApp): messages we send you and any you send us</li>
          </ul>
          <p>Some of these services store data outside the UAE, for example in the United States or the European Union.</p>
        </>
      ),
    },
    {
      heading: "How long we keep it",
      body: (
        <ul>
          <li>Booking details: for as long as you are a student and up to 12 months after your last session.</li>
          <li>Resource emails: until you ask us to delete them or unsubscribe from tips.</li>
          <li>Invoices and payment records: as long as UAE accounting rules require.</li>
          <li>Published reviews: until you ask us to take them down.</li>
          <li>Student portal records (study log, mock and practice attempts, notes): deleted 24 months after your portal access ends.</li>
        </ul>
      ),
    },
    {
      heading: "Your rights",
      body: (
        <p>
          You can ask to see the data we hold about you, correct it, have it deleted, take back your consent (for example to a published review or to exam
          tips), or object to how we use it. Message us on {reach} and we will reply within 30 days. These rights follow the UAE Personal Data Protection Law
          (Federal Decree-Law No. 45 of 2021).
        </p>
      ),
    },
    {
      heading: "Security",
      body: (
        <p>
          Data is sent over HTTPS, the student portal and admin area need a sign-in, and invoice links are private, unguessable links. No system is perfectly
          secure; if a breach affects you, we will tell you.
        </p>
      ),
    },
    {
      heading: "Children",
      body: (
        <p>Our services are for university students and professionals. We do not knowingly collect data from anyone under 18 without a parent or guardian.</p>
      ),
    },
    {
      heading: "Changes",
      body: <p>If this policy changes, the new version will appear here with a new date at the top.</p>,
    },
  ];

  return (
    <LegalPage
      title="Privacy Policy"
      updated={UPDATED}
      intro={
        <p>
          The short version: we collect only what we need to teach you and reply to you, we do not sell it, and you can ask us to delete it at any time. See
          also our{" "}
          <Link href="/terms" className="text-quant underline underline-offset-2">
            Terms of Service
          </Link>
          .
        </p>
      }
      sections={sections}
    />
  );
}
