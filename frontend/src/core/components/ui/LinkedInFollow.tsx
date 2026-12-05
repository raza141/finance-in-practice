import { siteConfig } from "@/core/config/site";

/** LinkedIn's "in" mark (one path, no image request). */
export const LINKEDIN_GLYPH =
  "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.65 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z";

/** Instagram's camera mark as a one-colour outline (no gradient: docs/brand.md bans them; Instagram allows the mono glyph). */
export function InstagramGlyph({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      <rect x="2" y="2" width="20" height="20" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </svg>
  );
}

/** "Follow us on Instagram": a neutral outline button, the same height and radius as ButtonLink lg and the LinkedIn button. */
export function InstagramFollow({ className = "" }: { className?: string }) {
  return (
    <a
      href={siteConfig.contact.instagramUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex h-12 items-center gap-2 rounded-btn border border-line px-5 text-[15px] font-semibold whitespace-nowrap text-ink transition-colors hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quant ${className}`}
    >
      <InstagramGlyph className="size-5" />
      Follow us on Instagram
    </a>
  );
}

/**
 * "Follow Finance in Practice" on the company LinkedIn page: the blue LinkedIn
 * button, the same height as ButtonLink lg and the instructor's Connect button.
 */
export function LinkedInFollow({ className = "" }: { className?: string }) {
  const href = siteConfig.contact.linkedinUrl;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`group inline-flex h-12 items-center gap-3 rounded-btn bg-linkedin pr-5 pl-2 text-white shadow-[0_10px_34px_-12px_rgb(10_102_194/0.9)] transition hover:-translate-y-0.5 hover:bg-linkedin-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quant ${className}`}
    >
      <span className="grid size-8 place-items-center rounded-md bg-white">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="#0A66C2" aria-hidden>
          <path d={LINKEDIN_GLYPH} />
        </svg>
      </span>
      <span className="text-[15px] font-semibold whitespace-nowrap">Follow {siteConfig.name}</span>
    </a>
  );
}

/** Footer: LinkedIn and Instagram as two logo buttons side by side (brand logos keep their marks; each has an aria-label). */
export function SocialIcons({ className = "" }: { className?: string }) {
  const link = "grid size-11 place-items-center rounded-btn border border-line text-muted transition-colors hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-quant";
  return (
    <div className={`flex gap-2 ${className}`}>
      <a href={siteConfig.contact.linkedinUrl} target="_blank" rel="noopener noreferrer" aria-label={`${siteConfig.name} on LinkedIn`} className={link}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden>
          <path d={LINKEDIN_GLYPH} />
        </svg>
      </a>
      <a href={siteConfig.contact.instagramUrl} target="_blank" rel="noopener noreferrer" aria-label={`${siteConfig.name} on Instagram`} className={link}>
        <InstagramGlyph className="size-5" />
      </a>
    </div>
  );
}
