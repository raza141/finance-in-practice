import type { Metadata } from "next";

import { OrderTicketForm } from "@/domains/testimonials/components/OrderTicketForm";

export const metadata: Metadata = {
  title: "Share your experience",
  description: "Studied or worked with Finance in Practice? Tell other students what it was like.",
  alternates: { canonical: "/testimonials/submit" },
  // Public reviews now go to Google; this form stays for anyone sent the link directly.
  robots: { index: false, follow: true },
};

export default function SubmitTestimonialPage() {
  return (
    <section aria-labelledby="submit-heading">
      <div className="page-container pt-10 pb-12 lg:pt-12 lg:pb-16">
        <div className="max-w-3xl">
          <h1 id="submit-heading" className="text-5xl leading-[1.05] font-normal tracking-tight italic sm:text-6xl">
            Share your experience
          </h1>
        </div>

        <div className="mt-12 max-w-6xl">
          <OrderTicketForm />
        </div>
      </div>
    </section>
  );
}
