import { SectionHeading } from "@/core/components/ui/SectionHeading";
import { MarketPulseCard } from "@/domains/market/components/MarketPulseCard";
import { MarketPulseSource } from "@/domains/market/server/MarketPulseSource";

/** Three reasons, one line each; the last one hands over to the live Market Pulse beside it. */
const POINTS = [
  {
    title: "Concept first",
    body: "The logic behind every formula, so you can rebuild it under exam pressure.",
  },
  {
    title: "A plan built around you",
    body: "Your exam date, weak topics and schedule set the pace. Nothing generic.",
  },
  {
    title: "Taught on real markets",
    body: "Every topic tied to live prices, rates and volatility, like this board.",
  },
];

export async function WhyUsSection() {
  const pulse = await MarketPulseSource.load();

  return (
    <section id="methodology" aria-labelledby="why-heading" className="border-t border-line">
      <div className="page-container py-12 lg:py-16">
        <SectionHeading id="why-heading" title="Theory that holds up in real markets" />

        <div className="mt-8 grid items-start gap-10 lg:grid-cols-2 xl:gap-16">
          {/* One panel, three text rows: the reasons aren't a sequence, so no numbering and no icon boxes. */}
          <ul className="flex min-w-0 flex-col divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {POINTS.map((point) => (
              <li key={point.title} className="flex flex-1 items-center p-6 sm:p-8">
                <div>
                  <h3 className="text-xl font-bold">{point.title}</h3>
                  <p className="mt-1.5 max-w-md leading-relaxed text-muted">{point.body}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="min-w-0">
            <MarketPulseCard pulse={pulse} />
          </div>
        </div>
      </div>
    </section>
  );
}
