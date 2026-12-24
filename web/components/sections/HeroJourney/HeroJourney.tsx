"use client";

import Link from "next/link";
import { siteContact } from "@/config/contact.config";
import JourneyMoodIllustration, {
  type JourneyMoodIllustrationName,
} from "./JourneyMoodIllustration";

const FEELING_CARDS = [
  {
    key: "relax",
    title: "Relax",
    desc: "Slow down & unwind",
    artwork: "relax",
    href: "/journey-passport?mood=relax",
  },
  {
    key: "explore",
    title: "Explore",
    desc: "Discover & adventure",
    artwork: "explore",
    href: "/journey-passport?mood=explore",
  },
  {
    key: "celebrate",
    title: "Celebrate",
    desc: "Make it unforgettable",
    artwork: "celebrate",
    href: "/journey-passport?mood=celebrate",
  },
  {
    key: "romance",
    title: "Romance",
    desc: "Moments that connect",
    artwork: "romance",
    href: "/journey-passport?mood=romance",
  },
  {
    key: "memory_makers",
    title: "Memory Makers",
    desc: "Make moments together",
    artwork: "memory",
    href: "/journey-passport?mood=memory_makers",
  },
] as const satisfies ReadonlyArray<{
  key: string;
  title: string;
  desc: string;
  artwork: JourneyMoodIllustrationName;
  href: string;
}>;

export default function HeroJourney() {
  return (
    <section className="relative flex min-h-[90vh] w-full items-center overflow-hidden">
      {/* Background Photograph */}
      <img
        src="/images/hero-coastal-family.webp"
        alt="Family overlooking a golden-hour coastal horizon"
        className="absolute inset-0 h-full w-full object-cover object-[78%_65%] lg:object-[right_bottom]"
      />

      {/* Readability Scrim (preserves sunset horizon & bottom-right family silhouette) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 38% 45%, rgba(20, 17, 14, 0.52) 0%, rgba(20, 17, 14, 0.25) 55%, rgba(20, 17, 14, 0.05) 100%)",
        }}
      />

      {/* Foreground Content: Main Hero + Plan Your 2027 Travels Spotlight */}
      <div className="relative z-10 mx-auto flex w-full max-w-[86rem] flex-col items-center gap-8 px-5 py-8 sm:px-8 sm:py-14 xl:flex-row xl:items-center xl:justify-between xl:gap-10 xl:px-12 xl:py-20">
        <div className="flex w-full max-w-3xl flex-col items-center text-center xl:items-center">
        {/* Eyebrow Pill */}
        <p className="inline-flex items-center rounded-full border border-[#F5C26B]/45 bg-[#1C1814]/70 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.26em] text-[#FAF6F0] backdrop-blur-md shadow-sm">
          YOUR JOURNEY, YOUR FEELING
        </p>

        {/* Semantic SEO H1 */}
        <h1 className="mt-3 text-xs font-semibold uppercase tracking-[0.14em] text-[#F5C26B] sm:text-sm">
          Customised Domestic &amp; International Holiday Packages
        </h1>

        {/* Primary Visual Headline */}
        <p className="mt-2 font-serif text-4xl font-semibold leading-[1.04] tracking-[-0.02em] text-[#FAF6F0] sm:mt-3 sm:text-5xl md:text-6xl lg:text-[4rem]">
          How do you want to{" "}
          <span className="relative inline-block">
            feel?
            <svg
              aria-hidden="true"
              viewBox="0 0 180 14"
              fill="none"
              className="pointer-events-none absolute -bottom-2 left-0 h-3 w-full text-[#F5C26B]"
              preserveAspectRatio="none"
            >
              <path
                d="M3 10.5C45 3.5 125 2.5 177 8.5"
                stroke="currentColor"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </p>

        {/* Subheadline */}
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#FAF6F0]/90 sm:mt-5 sm:text-base md:text-lg">
          Every journey begins with a feeling. Tell us yours, and we’ll create an experience around it.
        </p>

        {/* Mobile Above-the-Fold Conversion CTAs (< 768px) */}
        <div className="mt-5 flex w-full flex-col gap-3 md:hidden">
          <Link
            href="/journey-passport"
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#E5A93C] px-6 py-3 text-sm font-bold text-[#181410] shadow-lg transition hover:bg-[#E5A93C]/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5C26B]"
          >
            Start planning your journey <span aria-hidden="true" className="ml-2">→</span>
          </Link>
          <a
            href={`${siteContact.whatsappHref}?text=${encodeURIComponent("Hello Search My Vacation, I would like to start planning a thoughtful journey.")}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Chat with Search My Vacation on WhatsApp — opens in a new tab"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-full bg-white/95 px-6 py-3 text-sm font-bold text-[#181410] shadow-lg transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0 fill-[#25D366]">
              <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.09-1.33a9.98 9.98 0 0 0 4.95 1.3h.01c5.53 0 10.02-4.49 10.02-10.02C22.07 6.49 17.57 2 12.04 2Zm5.83 14.23c-.25.7-1.45 1.34-2.01 1.42-.52.08-1.18.11-1.91-.12-.44-.14-1-.33-1.72-.64-3.03-1.31-5.01-4.37-5.16-4.57-.15-.2-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.28-.3.61-.38.81-.38.2 0 .41.01.59.01.19 0 .44-.07.69.53.25.61.86 2.1.94 2.25.08.15.13.33.03.53-.1.2-.15.33-.3.5-.15.17-.32.39-.45.52-.15.15-.31.31-.13.61.18.3.79 1.3 1.7 2.11 1.17 1.04 2.16 1.36 2.46 1.51.3.15.48.13.66-.08.18-.2.76-.88.96-1.18.2-.3.41-.25.69-.15.28.1 1.78.84 2.09.99.3.15.51.23.58.36.08.13.08.76-.17 1.46Z" />
            </svg>
            Chat on WhatsApp
          </a>
        </div>

        {/* Mobile / Tablet Compact 2027 Calendar Card (< 1280px) — Visible Above Mood Cards */}
        <Link
          href="/holidays-2027"
          aria-label="Open 2027 India Holiday and Travel Calendar"
          className="mt-4 flex w-full items-center gap-3.5 rounded-2xl border border-[#F5C26B]/45 bg-[#181410]/75 p-3 text-left text-[#FAF6F0] backdrop-blur-md shadow-lg transition hover:border-[#F5951C] xl:hidden"
        >
          <div className="relative flex h-16 w-14 shrink-0 flex-col overflow-hidden rounded-lg border border-[#EADFD2] bg-[#FFFDF9] text-[#231F1D] shadow-sm">
            <div className="flex justify-evenly bg-[#2A211C] px-1 py-0.5">
              {Array.from({ length: 4 }).map((_, idx) => (
                <span key={idx} aria-hidden="true" className="h-1.5 w-1 rounded-full bg-[#FAF7F1]" />
              ))}
            </div>
            <div className="relative flex-1 overflow-hidden">
              <img src="/images/golden-hour.png" alt="" className="h-full w-full object-cover" />
              <div className="absolute inset-0 bg-white/65" />
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-serif text-[8px] font-semibold leading-none">Calendar</span>
                <span className="font-serif text-sm font-extrabold leading-tight">2027</span>
              </div>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-serif text-sm font-bold text-[#FAF6F0]">
              Plan Your 2027 Travels
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-[#FAF6F0]/80">
              Mark holidays, long weekends &amp; getaways
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[#F5951C] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#1C1814]">
            View
          </span>
        </Link>

        {/* Interactive 5-Card Staggered Grid (3 Top + 2 Bottom Centered on Desktop; Stacked on Mobile) */}
        <div className="mt-6 flex w-full flex-wrap justify-center gap-3 md:mt-8 md:gap-4">
          {FEELING_CARDS.map((card) => (
            <Link
              key={card.key}
              href={card.href}
              aria-label={`${card.title} — ${card.desc}`}
              className="group flex w-full basis-full items-center gap-3 rounded-2xl border border-[#F5C26B]/35 bg-[#1C1814]/[0.62] px-3.5 py-3 text-left text-[#FAF6F0] backdrop-blur-md shadow-[0_10px_24px_rgba(0,0,0,0.28)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#F5C26B]/80 hover:shadow-[0_14px_30px_rgba(0,0,0,0.36),0_0_20px_rgba(245,194,107,0.22)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5C26B] sm:basis-[calc(50%-0.5rem)] lg:basis-[calc(33.333%-0.75rem)]"
            >
              <div className="flex h-16 w-16 shrink-0 items-center justify-center transition-transform duration-300 group-hover:scale-105 sm:h-18 sm:w-20">
                <JourneyMoodIllustration name={card.artwork} />
              </div>

              <div className="min-w-0 flex-1">
                <p className="font-serif text-base font-bold leading-tight text-[#FAF6F0] sm:text-lg">
                  {card.title}
                </p>
                <p className="mt-1 text-xs leading-snug text-[#FAF6F0]/80">
                  {card.desc}
                </p>
              </div>

              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#F5C26B]/45 bg-[#F5C26B]/15 text-sm font-bold text-[#F5C26B] transition-all duration-300 group-hover:bg-[#F5C26B] group-hover:text-[#1C1814]"
              >
                →
              </span>
            </Link>
          ))}
        </div>

        {/* Hero Footer Tagline */}
        <div className="mt-8 w-full max-w-md space-y-1.5">
          <div className="flex items-center justify-center gap-3">
            <span className="h-px flex-1 bg-[#F5C26B]/45" />
            <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#F5C26B]">
              YOUR NEXT CHAPTER STARTS HERE
            </p>
            <span className="h-px flex-1 bg-[#F5C26B]/45" />
          </div>
          <p className="font-serif text-sm italic text-[#FAF6F0]/85 sm:text-base">
            Thoughtfully curated. Entirely yours.
          </p>
        </div>
        </div>

        {/* Right Spotlight: Plan Your 2027 Travels (Desk Calendar + CTA, Desktop >= 1280px) */}
        <aside
          aria-label="2027 India Holiday & Travel Calendar"
          className="hidden xl:flex xl:self-start xl:mt-4 xl:mb-0 xl:mr-8 xl:w-full xl:max-w-md xl:flex-row xl:items-center xl:gap-4 xl:border-l xl:border-white/35 xl:pl-8 xl:text-left xl:text-[#FAF6F0]"
        >
          {/* Spiral Desk Calendar Card */}
          <Link
            href="/holidays-2027"
            aria-label="Open 2027 Travel Calendar"
            className="group relative flex w-36 shrink-0 flex-col overflow-hidden rounded-xl border border-[#EADFD2] bg-[#FFFDF9] text-[#231F1D] shadow-[0_14px_28px_rgba(0,0,0,0.45)] transition-transform duration-300 hover:-translate-y-1 sm:w-40"
          >
            {/* Spiral Rings */}
            <div className="flex justify-evenly bg-[#2A211C] px-2 py-1">
              {Array.from({ length: 7 }).map((_, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  className="h-2.5 w-1.5 rounded-full border border-[#D8C7B4] bg-[#FAF7F1]"
                />
              ))}
            </div>
            <div className="relative h-20 w-full overflow-hidden">
              <img
                src="/images/golden-hour.png"
                alt="2027 Travel Calendar"
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-white/75 via-white/35 to-transparent" />
              <div className="absolute inset-x-0 top-1.5 px-2 text-center">
                <p className="font-serif text-[11px] font-semibold leading-tight text-[#231F1D]">
                  Travel Calendar
                </p>
                <p className="font-serif text-xl font-extrabold leading-none text-[#231F1D]">
                  2027
                </p>
              </div>
            </div>
            <div className="h-2 w-full bg-gradient-to-r from-[#C89D66] via-[#E5C18A] to-[#B68952]" />
          </Link>

          {/* Spotlight Copy & CTA */}
          <div className="flex flex-col items-center sm:items-start sm:pr-8 xl:pr-0">
            <h2 className="font-serif text-2xl font-bold leading-tight text-[#FAF6F0] drop-shadow-sm">
              Plan Your <span className="block sm:inline">2027 Travels</span>
            </h2>
            <p className="mt-1.5 max-w-[230px] text-xs leading-relaxed text-[#FAF6F0]/90 sm:text-sm">
              Mark holidays, long weekends and your next getaway.
            </p>
            <Link
              href="/holidays-2027"
              className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#F5951C] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#1C1814] shadow-[0_8px_20px_rgba(0,0,0,0.35)] transition hover:bg-[#F36523] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5C26B]"
            >
              <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3"
                />
              </svg>
              Download 2027 Calendar
            </Link>
          </div>
        </aside>
      </div>
    </section>
  );
}
