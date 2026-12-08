import { BookSplitButton } from "@/core/components/ui/BookButton";
import { ButtonLink } from "@/core/components/ui/ButtonLink";

import { HeroShowcase } from "./HeroShowcase";
import { BookingShot, CalculatorShot, MistakesShot, MockShot, PlanShot, TimerShot, TopicShot } from "./PortalShots";

const HEADLINE: { text: string; accent?: boolean }[][] = [
  [{ text: "CFA®" }, { text: "&" }, { text: "FRM®" }, { text: "Tutoring" }],
  [{ text: "in" }, { text: "Abu", accent: true }, { text: "Dhabi", accent: true }, { text: "& Online" }],
];

export function HeroSection() {
  return (
    <section aria-labelledby="hero-heading" className="relative overflow-hidden">
      <div className="page-container grid items-center gap-8 pt-8 pb-8 sm:pt-10 lg:grid-cols-2 xl:gap-16 lg:pt-6 lg:pb-8">
        <div className="@container relative z-10">
          <h1
            id="hero-heading"
            // Two lines at every width: each line is ~10.7em wide, so 9% of the column (cqw) always fits; capped at the old size.
            className="text-[min(9cqw,4.1rem)] leading-[1.08] font-semibold tracking-tight"
          >
            {HEADLINE.map((line, i) => (
              <span key={i} className="block whitespace-nowrap">
                {line.map((word) => (
                  <span key={word.text}>
                    <span data-anim="hero-word" className={`inline-block ${word.accent ? "text-quant" : ""}`}>
                      {word.text.endsWith("®") ? (
                        <>
                          {word.text.slice(0, -1)}
                          <sup className="text-[0.4em]">®</sup>
                        </>
                      ) : (
                        word.text
                      )}
                    </span>{" "}
                  </span>
                ))}
              </span>
            ))}
          </h1>

          <p data-anim="hero-subtitle" className="mt-6 max-w-xl text-lg leading-relaxed text-ink/85 sm:text-xl">
            <strong className="font-semibold text-ink">1-on-1 exam prep</strong> that starts with a free diagnostic.
          </p>

          <ul data-anim="hero-subtitle" className="mt-5 flex flex-wrap gap-2 text-sm font-medium">
            <li className="rounded-full border border-line bg-surface-raised px-3.5 py-1.5 text-ink">At your home · Abu Dhabi</li>
            <li className="rounded-full border border-quant/40 bg-quant/10 px-3.5 py-1.5 text-ink">Live online · Dubai &amp; UAE</li>
          </ul>

          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <span data-anim="hero-cta" className="star-border">
              <BookSplitButton />
            </span>
            <span data-anim="hero-cta">
              <ButtonLink href="/courses" variant="secondary" size="lg" className="h-11! w-full sm:w-auto">
                See courses
              </ButtonLink>
            </span>
          </div>
        </div>

        {/* The real product, not decoration: seven screens the visitor switches between. */}
        <div data-anim="hero-canvas" className="mx-auto w-full max-w-xl lg:mr-0 xl:max-w-2xl">
          <HeroShowcase
            screens={[
              {
                id: "mock",
                label: "Mock exam",
                description: "A timed mock exam with a question map, flags, crossed-out answers and a scratchpad.",
                node: <MockShot />,
              },
              {
                id: "calculator",
                label: "Financial calculator",
                href: "/financial-calculator",
                description: "The free financial calculator: a cash-flow worksheet with every value in view, the keystrokes numbered beside it, and a panel you resize.",
                node: <CalculatorShot />,
              },
              { id: "plan", label: "Study plan", description: "This week's study plan with the days left to the exam.", node: <PlanShot /> },
              {
                id: "timer",
                label: "Study timer",
                description: "The study timer: a running session against today's study goal, with pause, finish and a full-screen focus view.",
                node: <TimerShot />,
              },
              { id: "progress", label: "Progress", description: "A score for every topic after each mock.", node: <TopicShot /> },
              {
                id: "mistakes",
                label: "Mistakes",
                description: "The mistakes notebook: every question missed or flagged, ready to retake.",
                node: <MistakesShot />,
              },
              { id: "booking", label: "Booking", description: "Booking a session: pick a day, then a time.", node: <BookingShot /> },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
