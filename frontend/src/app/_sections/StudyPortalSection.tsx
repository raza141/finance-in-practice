import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { SectionHeading } from "@/core/components/ui/SectionHeading";

import { PortalShot } from "./PortalShots";

const CARDS: {
  tag: string;
  title: string;
  shot: ReactNode;
  points: string[];
}[] = [
  {
    tag: "Student portal",
    title: "Your whole prep in one place",
    shot: <PortalShot />,
    points: [
      "A score for every topic after each mock, and its trend across retakes",
      "Go back over only what you got wrong, flagged or noted, with explanations",
      "Your tutor sees your results too, so the next session starts on your weakest topic",
      "Book or move sessions, and see every past and upcoming one",
      "A study plan built around your exam date, plus your materials",
      "Hours left and payments; add it to your phone’s home screen like an app",
    ],
  },
];

export function StudyPortalSection() {
  return (
    <section id="portal" aria-labelledby="portal-heading" className="border-t border-line">
      <div className="page-container py-12 lg:py-16">
        <SectionHeading id="portal-heading" title="Your prep keeps going between sessions" />
        {/* Alternating rows: each screen large beside what it does, not three equal cards. */}
        <div className="mt-10 grid gap-14 lg:gap-20">
          {CARDS.map((card, i) => (
            <article key={card.tag} className="grid items-center gap-8 md:grid-cols-2 lg:gap-16">
              <div
                className={`overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_30px_80px_-40px_rgb(0_0_0/0.9)] *:border-b-0 ${i % 2 ? "md:order-2" : ""}`}
              >
                {card.shot}
              </div>
              <div>
                <h3 className="font-serif text-2xl font-normal italic sm:text-3xl">{card.title}</h3>
                <ul className="mt-5 grid gap-3 text-muted">
                  {card.points.map((p) => (
                    <li key={p} className="flex gap-3">
                      <Check aria-hidden className="mt-1 size-4 shrink-0 text-quant" />
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
