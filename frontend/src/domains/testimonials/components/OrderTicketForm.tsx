"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { ApiError } from "@/core/http/ApiError";

import { TestimonialApiClient } from "../services/TestimonialApiClient";
import { TestimonialContract, TestimonialValidationError, type SubmitTestimonialRequest } from "../services/TestimonialContract";
import type { OrderSide, Testimonial, Ticker } from "../types";
import { OrderBookCard } from "./OrderBookCard";

type Phase = { kind: "editing"; error?: string } | { kind: "sending" } | { kind: "sent" };

const client = new TestimonialApiClient();
const { LIMITS, TICKERS, SIDES, COUNTRIES } = TestimonialContract;
const SCALE = Array.from({ length: LIMITS.conviction.max - LIMITS.conviction.min + 1 }, (_, i) => LIMITS.conviction.min + i);

const FIELD =
  "w-full rounded-md border border-line bg-canvas/80 px-3 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted/50 focus:border-quant/70 disabled:opacity-60";

/** Parse a score input; null when blank or not a whole number. */
const score = (raw: string): number | null => (/^\d{1,3}$/.test(raw.trim()) ? Number(raw) : null);

/**
 * "Order Ticket": the public testimonial form, framed as placing a trade.
 * The yield readout uses the same formula and rounding as the database.
 * Submissions wait for admin approval before reaching the order book.
 */
export function OrderTicketForm() {
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });
  const [side, setSide] = useState<OrderSide>("BUY");
  const [ticker, setTicker] = useState<Ticker | "">("");
  const [conviction, setConviction] = useState<number | null>(null);
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  /** Text fields mirrored for the live preview; the form itself stays uncontrolled. */
  const [draft, setDraft] = useState({ author: "", context: "", country: "", city: "", quote: "" });

  const beforeScore = score(before);
  const afterScore = score(after);
  const preview = beforeScore !== null && afterScore !== null ? TestimonialContract.yieldPercent(beforeScore, afterScore) : null;

  // What the card on the home page will look like once approved. The score
  // joins in when course, rating and both scores are filled.
  const previewCard: Testimonial = {
    id: "preview",
    author: draft.author.trim() || "Your name",
    context: draft.context.trim() || "Your role",
    country: draft.country.trim() || undefined,
    city: draft.city.trim() || undefined,
    quote: draft.quote.trim() || "Your note will appear here as you type.",
    fill:
      ticker && conviction !== null && beforeScore !== null && afterScore !== null && preview !== null
        ? { side, ticker, conviction, beforeScore, afterScore, yieldPercent: preview }
        : null,
    ...(ticker && { program: TICKERS[ticker] }),
  };

  function onDraftInput(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (key: keyof typeof draft) => String(data.get(key) ?? "");
    setDraft({ author: text("author"), context: text("context"), country: text("country"), city: text("city"), quote: text("quote") });
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: SubmitTestimonialRequest = {
      author: String(form.get("author") ?? ""),
      email: String(form.get("email") ?? ""),
      context: String(form.get("context") ?? ""),
      country: String(form.get("country") ?? ""),
      city: String(form.get("city") ?? ""),
      ticker,
      side,
      conviction: conviction ?? Number.NaN,
      beforeScore: beforeScore ?? Number.NaN,
      afterScore: afterScore ?? Number.NaN,
      quote: String(form.get("quote") ?? ""),
      consent: form.get("consent") === "on",
      website: String(form.get("website") ?? ""),
    };

    if (conviction === null) {
      setPhase({ kind: "editing", error: "Tap a number from 1 to 10 for how likely you are to recommend us." });
      return;
    }

    try {
      TestimonialContract.parseSubmission(body);
    } catch (error) {
      if (error instanceof TestimonialValidationError) {
        setPhase({ kind: "editing", error: capitalise(error.message) });
        return;
      }
      throw error;
    }

    setPhase({ kind: "sending" });
    try {
      await client.submit(body);
      setPhase({ kind: "sent" });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Something went wrong. Please retry.";
      setPhase({ kind: "editing", error: message });
    }
  }

  if (phase.kind === "sent") {
    return (
      <div role="status" className="rounded-xl border border-quant/40 bg-canvas/80 p-6 backdrop-blur-md">
        <h3 className="text-2xl">Thank you for sharing.</h3>
        <p className="mt-3 text-sm leading-relaxed text-muted">Your review goes live once it&rsquo;s approved.</p>
      </div>
    );
  }

  const busy = phase.kind === "sending";

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2 xl:gap-12">
      <form
        onSubmit={onSubmit}
        onInput={(e) => onDraftInput(e.currentTarget)}
        noValidate
        aria-labelledby="order-ticket-heading"
        className="relative rounded-xl border border-line bg-canvas/80 backdrop-blur-md"
      >
        <div className="border-b border-line px-5 py-3">
          <h3 id="order-ticket-heading" className="text-sm font-semibold">
            Your review
          </h3>
        </div>

        <fieldset disabled={busy} className="grid gap-5 p-5">
          {/* Side: BUY / HOLD segmented control */}
          <div role="radiogroup" aria-label="Side" className="grid grid-cols-2 gap-2">
            {(Object.keys(SIDES) as OrderSide[]).map((option) => (
              <label
                key={option}
                className={`cursor-pointer rounded-md border py-2.5 text-center text-sm font-semibold tracking-wider transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-quant ${
                  side === option
                    ? option === "BUY"
                      ? "border-quant bg-quant/15 text-quant"
                      : "border-gold bg-surface-raised text-gold"
                    : "border-line text-muted hover:text-ink"
                }`}
              >
                <input type="radio" name="side" value={option} checked={side === option} onChange={() => setSide(option)} className="sr-only" />
                {/* Stored as BUY / HOLD; shown in plain words. */}
                {SIDES[option]}
              </label>
            ))}
          </div>

          <Field label="Course">
            <select
              name="ticker"
              required
              value={ticker}
              onChange={(e) => setTicker(TestimonialContract.isTicker(e.target.value) ? e.target.value : "")}
              className={FIELD}
            >
              <option value="" disabled>
                Select…
              </option>
              {(Object.keys(TICKERS) as Ticker[]).map((t) => (
                <option key={t} value={t}>
                  {TICKERS[t]}
                </option>
              ))}
            </select>
          </Field>

          <div role="radiogroup" aria-labelledby="conviction-label">
            <div className="flex items-baseline justify-between">
              <p id="conviction-label" className="text-xs text-muted">
                Would you recommend us?
              </p>
              <output className="tabular-data text-sm font-semibold text-quant">{conviction ?? "–"}/10</output>
            </div>
            <div className="mt-3 grid grid-cols-5 gap-1.5 sm:grid-cols-10">
              {SCALE.map((n) => (
                <label
                  key={n}
                  className={`tabular-data flex h-11 cursor-pointer items-center justify-center rounded-md border text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-quant ${
                    conviction === n ? "border-quant bg-quant/15 text-quant" : "border-line text-muted hover:border-quant/50 hover:text-ink"
                  }`}
                >
                  <input type="radio" name="conviction" value={n} checked={conviction === n} onChange={() => setConviction(n)} className="sr-only" />
                  {n}
                </label>
              ))}
            </div>
            <div aria-hidden className="tabular-data mt-1 flex justify-between text-[10px] text-muted/70">
              <span>Not likely</span>
              <span>Absolutely</span>
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3">
            <Field label="Mock score before (%)">
              <input
                name="beforeScore"
                inputMode="numeric"
                placeholder="55"
                value={before}
                onChange={(e) => setBefore(e.target.value.replace(/\D/g, "").slice(0, 3))}
                className={`${FIELD} tabular-data`}
              />
            </Field>
            <Field label="Latest mock score (%)">
              <input
                name="afterScore"
                inputMode="numeric"
                placeholder="80"
                value={after}
                onChange={(e) => setAfter(e.target.value.replace(/\D/g, "").slice(0, 3))}
                className={`${FIELD} tabular-data`}
              />
            </Field>
          </div>

          <Field label="Note" hint={`${draft.quote.length} / ${LIMITS.quote.max}`}>
            <textarea
              name="quote"
              required
              rows={4}
              minLength={LIMITS.quote.min}
              maxLength={LIMITS.quote.max}
              className={`${FIELD} resize-y font-sans leading-relaxed`}
            />
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Name">
              <input name="author" required autoComplete="name" maxLength={LIMITS.author.max} className={FIELD} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" required autoComplete="email" maxLength={254} className={FIELD} />
            </Field>
          </div>
          <Field label="Who you are">
            <input name="context" required maxLength={LIMITS.context.max} placeholder="CFA Level II candidate" className={FIELD} />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Country">
              <input
                name="country"
                required
                list="order-ticket-countries"
                autoComplete="country-name"
                maxLength={LIMITS.country.max}
                placeholder="United Arab Emirates"
                className={FIELD}
              />
              <datalist id="order-ticket-countries">
                {COUNTRIES.map((country) => (
                  <option key={country} value={country} />
                ))}
              </datalist>
            </Field>
            <Field label="City">
              <input name="city" required autoComplete="address-level2" maxLength={LIMITS.city.max} placeholder="Abu Dhabi" className={FIELD} />
            </Field>
          </div>

          {/* Honeypot: hidden from people and assistive tech, tempting to bots. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-px w-px opacity-0" />

          <label className="flex items-start gap-3 text-xs leading-relaxed text-muted">
            <input name="consent" type="checkbox" required className="mt-0.5 h-4 w-4 accent-[var(--color-quant)]" />
            <span className="font-sans">I agree that Finance in Practice may publish my name, the details above and my note on its website.</span>
          </label>

          {phase.kind === "editing" && phase.error && (
            <p role="alert" className="text-sm text-gold">
              {phase.error}
            </p>
          )}

          <button type="submit" className="h-12 rounded-btn bg-gold font-semibold text-canvas transition-colors hover:bg-gold-bright disabled:opacity-60">
            {busy ? "Sending…" : "Submit review"}
          </button>
        </fieldset>
      </form>

      <aside aria-label="Live preview" className="lg:sticky lg:top-28">
        <p className="text-xs text-muted">Preview</p>
        <div className="mt-3">
          <OrderBookCard testimonial={previewCard} />
        </div>
      </aside>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs text-muted ">{label}</span>
      <span className="mt-2 block">{children}</span>
      {hint && <span className="tabular-data mt-1.5 block text-right text-xs text-muted/80">{hint}</span>}
    </label>
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1) + ".";
}
