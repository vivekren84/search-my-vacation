import Image from "next/image";
import Link from "next/link";
import Container from "@/components/layout/Container";
import { WishlistHeartButton } from "@/components/discovery/WishlistHeartButton";
import { getTripAnchorForDestination } from "@/config/trip-anchors.config";
import { getComfortSignalsForDestination } from "@/config/comfort-signals.config";

export type EditorialCardItem = {
  destinationId?: string;
  title: string;
  label: string;
  copy: string;
  image: string;
  alt: string;
  prompt?: string;
  passportHref?: string;
  passportLabel?: string;
  themeTags?: readonly string[];
};

function anchorFor(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export function EditorialCardGrid({ items, tone = "light", selectedId, onSelect, detailId }: { items: EditorialCardItem[]; tone?: "light" | "dark"; selectedId?: string; onSelect?: (item: EditorialCardItem, trigger: HTMLButtonElement) => void; detailId?: string }) {
  const dark = tone === "dark";
  return (
    <div className="mx-auto grid max-w-[72rem] items-stretch gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item, idx) => {
        const isSelected = Boolean(item.destinationId && selectedId === item.destinationId);
        const anchor = item.destinationId ? getTripAnchorForDestination(item.destinationId) : null;
        const comfortSignals = getComfortSignalsForDestination(item.destinationId);
        return (
          <article
            id={anchorFor(item.title)}
            key={item.title}
            className={`group flex min-w-0 scroll-mt-32 flex-col overflow-hidden rounded-[1.75rem] border ${
              dark
                ? "border-white/15 bg-white/5"
                : isSelected
                ? "border-[#F5951C] bg-white shadow-[0_18px_42px_rgba(91,55,18,.13)] dark:bg-[#161412]"
                : "border-[#e4d2b5] bg-white shadow-[0_14px_34px_rgba(91,55,18,.07)] dark:border-white/10 dark:bg-[#161412]"
            }`}
          >
            <div className="relative aspect-[4/3] overflow-hidden">
              <Image
                src={item.image}
                alt={item.alt}
                fill
                priority={idx < 2}
                fetchPriority={idx === 0 ? "high" : undefined}
                loading={idx >= 3 ? "lazy" : undefined}
                quality={75}
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                className="object-cover transition duration-700 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
              />
              {item.destinationId ? (
                <div className="absolute right-3 top-3 z-10">
                  <WishlistHeartButton
                    slug={item.destinationId}
                    name={item.title}
                    regionLabel={item.label}
                    imageUrl={item.image}
                  />
                </div>
              ) : null}
            </div>
            <div className="flex flex-1 flex-col px-8 pb-10 pt-8 sm:px-9 sm:pb-11 sm:pt-9">
              <p className={`text-[0.68rem] font-bold uppercase tracking-[.15em] ${dark ? "text-[#F5951C]" : "text-[#2A211C] dark:text-[#F5951C]"}`}>{item.label}</p>
              <h3 className={`mt-4 font-serif text-3xl leading-[1.12] tracking-[-.035em] ${dark ? "text-white" : "text-[#2A211C] dark:text-[#F5EFEA]"}`}>{item.title}</h3>
              {anchor ? (
                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[0.72rem] font-medium" data-testid="trip-anchor-badges">
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${dark ? "bg-white/10 text-white/80" : "bg-[#f4ebe1] text-[#6b4c28] dark:bg-white/10 dark:text-white/80"}`}>
                    <span aria-hidden="true">⏱</span> {anchor.duration}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${dark ? "bg-white/10 text-white/80" : "bg-[#f4ebe1] text-[#6b4c28] dark:bg-white/10 dark:text-white/80"}`}>
                    <span aria-hidden="true">🗓</span> {anchor.bestMonths}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${dark ? "bg-white/10 text-white/80" : "bg-[#f4ebe1] text-[#6b4c28] dark:bg-white/10 dark:text-white/80"}`}>
                    <span aria-hidden="true">🕊</span> {anchor.pace}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${dark ? "bg-white/10 text-white/80" : "bg-[#f4ebe1] text-[#6b4c28] dark:bg-white/10 dark:text-white/80"}`}>
                    <span aria-hidden="true">✨</span> {anchor.comfortTier}
                  </span>
                </div>
              ) : item.themeTags && item.themeTags.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-[0.72rem] font-medium" data-testid="inspiration-theme-badges">
                  {item.themeTags.map((tag) => (
                    <span key={tag} className={`inline-flex items-center rounded-full px-2.5 py-1 ${dark ? "bg-white/10 text-white/80" : "bg-[#f4ebe1] text-[#6b4c28] dark:bg-white/10 dark:text-white/80"}`}>
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
              {comfortSignals.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[0.68rem] font-medium" data-testid="card-comfort-signals">
                  {comfortSignals.slice(0, 2).map((sig) => (
                    <span key={sig.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${dark ? "bg-white/10 text-white/70" : "bg-[#f2efe9] text-[#5c4a38] dark:bg-white/10 dark:text-white/75"}`}>
                      <span aria-hidden="true">{sig.icon}</span> {sig.shortTag}
                    </span>
                  ))}
                </div>
              ) : null}
              <p className={`mt-4 text-[0.925rem] leading-7 ${dark ? "text-white/72" : "text-[#2A211C] dark:text-white/80"}`}>{item.copy}</p>
              {item.prompt ? <p className={`mt-6 border-t pt-5 text-sm italic leading-7 ${dark ? "border-white/15 text-white/62" : "border-[#eadcc8] text-[#80664d] dark:border-white/10 dark:text-white/65"}`}>{item.prompt}</p> : null}
              {item.passportHref ? <Link href={item.passportHref} className={`mt-auto inline-flex min-h-12 items-center justify-between border-t pt-6 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 ${dark ? "border-white/15 text-[#F5951C] focus-visible:outline-[#F5951C]" : "border-[#eadcc8] text-[#8a581f] focus-visible:outline-[#2A211C] dark:border-white/10 dark:text-[#F5951C]"}`}>{item.passportLabel ?? "Begin with this idea"}<span aria-hidden="true">→</span></Link> : null}
              {onSelect && item.destinationId ? <button type="button" onClick={(event) => onSelect(item, event.currentTarget)} aria-haspopup="dialog" aria-expanded={isSelected} aria-controls={detailId} className={`mt-auto inline-flex min-h-12 items-center justify-between border-t pt-6 text-left text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-4 ${dark ? "border-white/15 text-[#F5951C] focus-visible:outline-[#F5951C]" : "border-[#eadcc8] text-[#8a581f] focus-visible:outline-[#2A211C] dark:border-white/10 dark:text-[#F5951C]"}`}>{isSelected ? "Journey details open" : "Explore suggested journeys"}<span aria-hidden="true">{isSelected ? "✓" : "→"}</span></button> : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function EditorialContinuation({ eyebrow, title, copy, label, closingChapter = false }: { eyebrow: string; title: string; copy: string; label: string; closingChapter?: boolean }) {
  return <section className={closingChapter ? "pt-[clamp(6rem,10vw,9rem)] pb-[clamp(5rem,8vw,7rem)]" : "pb-[var(--layout-section-space)]"}><Container variant="reading"><div className="rounded-[2rem] bg-[#2A211C] p-[clamp(2rem,5vw,3.5rem)] text-center text-white shadow-[0_18px_45px_rgba(55,31,13,.18)]"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#F5951C]">{eyebrow}</p><h2 className="mt-4 font-serif text-4xl leading-[1.08] tracking-[-.045em] sm:text-5xl">{title}</h2><p className="mx-auto mt-5 max-w-2xl leading-8 text-white/72">{copy}</p><Link href="/journey-passport" className="mt-8 inline-flex rounded-full bg-[#F5951C] px-7 py-3 text-sm font-bold text-[#2A211C] transition hover:bg-[#F5951C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5951C]">{label} <span aria-hidden="true" className="ml-2">→</span></Link></div></Container></section>;
}
