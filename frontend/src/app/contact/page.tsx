import { CalendarDays, ChevronRight, type LucideIcon, Mail, MapPin, MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ButtonLink } from "@/core/components/ui/ButtonLink";
import { InstagramFollow, LinkedInFollow } from "@/core/components/ui/LinkedInFollow";
import { siteConfig } from "@/core/config/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "Get in touch with Finance in Practice or book a free 30-minute diagnostic session.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const { email, calUrl, whatsapp } = siteConfig.contact;

  const channels: {
    label: string;
    icon: LucideIcon;
    value: string;
    note?: string;
    href: string;
    external: boolean;
  }[] = [
    {
      label: "WhatsApp",
      icon: MessageCircle,
      value: whatsapp.display,
      note: whatsapp.owner,
      href: `https://wa.me/${whatsapp.number}?text=${encodeURIComponent(whatsapp.greeting)}`,
      external: true,
    },
    {
      label: "Calendar",
      icon: CalendarDays,
      value: "cal.com/raza141",
      href: calUrl,
      external: true,
    },
    ...(email
      ? [
          {
            label: "Email",
            icon: Mail,
            value: email,
            href: `mailto:${email}`,
            external: true,
          },
        ]
      : []),
  ];

  return (
    <section aria-labelledby="contact-heading">
      <div className="page-container pt-10 pb-12 lg:pt-12 lg:pb-16">
        <div>
          <h1 id="contact-heading" className="max-w-2xl text-5xl leading-[1.05] font-normal tracking-tight italic sm:text-6xl">
            Let&rsquo;s talk about where you want to be
          </h1>

          {/* One contact list, like a phone's contact card: icon, how, and what it opens. Not four loose tiles. */}
          <ul className="mt-8 max-w-xl divide-y divide-line overflow-hidden rounded-2xl border border-white/10 bg-canvas/60 backdrop-blur-md">
            {channels.map((channel) => (
              <li key={channel.label}>
                <Link
                  href={channel.href}
                  {...(channel.external ? { target: "_blank", rel: "noreferrer" } : {})}
                  className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-quant"
                >
                  <span
                    aria-hidden
                    className={`grid size-10 shrink-0 place-items-center rounded-xl ${channel.label === "WhatsApp" ? "bg-whatsapp/15 text-whatsapp" : "bg-surface-raised text-quant"}`}
                  >
                    <channel.icon strokeWidth={1.75} className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted">{channel.label}</span>
                    <span className="block truncate text-ink">{channel.value}</span>
                    {channel.note && <span className="block text-xs text-muted">{channel.note}</span>}
                  </span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            ))}
            <li className="flex items-center gap-4 px-5 py-4">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-raised text-quant">
                <MapPin strokeWidth={1.75} className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">Where</span>
                <span className="block text-ink">
                  {siteConfig.delivery.onsiteCity} · {siteConfig.delivery.onsiteArea}
                </span>
                <span className="block text-xs text-muted">At your home, or live online across the UAE</span>
              </span>
            </li>
          </ul>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <ButtonLink href={siteConfig.navCta.href} size="lg">
              {siteConfig.navCta.label}
            </ButtonLink>
            <LinkedInFollow />
            <InstagramFollow />
          </div>
        </div>
      </div>
    </section>
  );
}
