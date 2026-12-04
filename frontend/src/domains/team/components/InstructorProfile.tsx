import Image from "next/image";

import { InstagramFollow, LINKEDIN_GLYPH, LinkedInFollow } from "@/core/components/ui/LinkedInFollow";

import type { Instructor } from "../types";

interface InstructorProfileProps {
  instructor: Instructor;
  index: number;
  total: number;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** One instructor on the About page: portrait, then who they are. */
export function InstructorProfile({ instructor, index, total }: InstructorProfileProps) {
  const headingId = `${instructor.id}-name`;
  const counter = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;

  return (
    <section aria-labelledby={headingId} className="page-container py-10 lg:py-14">
      <div className="grid w-full items-center gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div className="mx-auto w-full max-w-[13rem] sm:max-w-sm">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] border border-white/15 bg-surface/60">
            {instructor.photo ? (
              <Image
                src={instructor.photo}
                alt={`Portrait of ${instructor.name}`}
                fill
                sizes="(min-width: 1024px) 24rem, 20rem"
                // External links skip the optimizer, which only allows configured hosts.
                unoptimized={!instructor.photo.startsWith("/")}
                className="object-cover"
              />
            ) : (
              <div className="grid h-full place-items-center">
                <span className="font-serif text-7xl font-normal text-muted italic">{initials(instructor.name)}</span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6 sm:p-8">
          {total > 1 && <p className="mb-4 text-sm text-muted">Instructor {counter}</p>}
          <h2 id={headingId} className="text-4xl leading-[1.05] font-normal tracking-tight italic sm:text-6xl">
            {instructor.name}
          </h2>
          <p className="mt-3 text-base text-muted">{instructor.role}</p>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink/90">{instructor.bio}</p>

          <div className="mt-8 grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-sm font-semibold text-muted">Education</h3>
              <ul className="mt-3 space-y-1.5 text-sm text-ink/90">
                {instructor.education.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-muted">Background</h3>
              <p className="mt-3 text-sm leading-relaxed text-ink/90">{instructor.background}</p>
            </div>
          </div>

          <ul className="mt-8 flex flex-wrap gap-2">
            {instructor.highlights.map((tag) => (
              <li key={tag} className="rounded-full border border-line px-3 py-1 text-xs text-muted">
                {tag}
              </li>
            ))}
          </ul>

          {/* The instructor's own profile, then the company page to follow. */}
          <div className="mt-8 flex flex-wrap gap-3">
            {instructor.links?.map((link) =>
              link.label === "LinkedIn" ? (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${instructor.name} on LinkedIn`}
                  className="group inline-flex items-center gap-3 rounded-xl bg-linkedin py-2.5 pr-5 pl-2.5 text-white shadow-[0_10px_34px_-12px_rgb(10_102_194/0.9)] transition hover:-translate-y-0.5 hover:bg-linkedin-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quant"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-white">
                    <svg viewBox="0 0 24 24" width="20" height="20" className="fill-linkedin" aria-hidden>
                      <path d={LINKEDIN_GLYPH} />
                    </svg>
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-sm font-semibold">Connect on LinkedIn</span>
                    <span className="text-xs text-white/75">{link.href.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "")}</span>
                  </span>
                </a>
              ) : (
                <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="self-center text-sm text-quant underline decoration-ink/30 underline-offset-4 hover:decoration-current">
                  {link.label} ↗
                </a>
              ),
            )}
            <LinkedInFollow />
            <InstagramFollow className="self-center" />
          </div>
        </div>
      </div>
    </section>
  );
}
