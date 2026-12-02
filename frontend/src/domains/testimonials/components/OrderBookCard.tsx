import { TestimonialContract } from "../services/TestimonialContract";
import type { Testimonial } from "../types";

/** One approved testimonial as a plain review: the quote, then who said it, their course and score change. Older ones without scores show the outcome line. */
export function OrderBookCard({ testimonial }: { testimonial: Testimonial; index?: number }) {
  const { fill } = testimonial;
  const location = [testimonial.city, testimonial.country].filter(Boolean).join(", ");
  const course = fill ? TestimonialContract.TICKERS[fill.ticker] : testimonial.program;

  return (
    <article className="flex flex-col rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm sm:p-6">
      <blockquote className="flex-1 text-[15px] leading-relaxed whitespace-pre-line text-ink/90">{testimonial.quote}</blockquote>
      {!fill && testimonial.outcome && <p className="mt-3 text-sm text-muted">{testimonial.outcome}</p>}

      <footer className="mt-5 border-t border-line/70 pt-4 text-sm">
        <span className="font-semibold text-ink">{testimonial.author}</span>
        <span className="text-muted"> · {testimonial.context}</span>
        {(course || location) && <span className="mt-0.5 block text-xs text-muted">{[course, location].filter(Boolean).join(" · ")}</span>}
        {fill && (
          <span className="tabular-data mt-1 block text-xs text-muted">
            Practice score {fill.beforeScore}% to {fill.afterScore}%
          </span>
        )}
      </footer>
    </article>
  );
}
