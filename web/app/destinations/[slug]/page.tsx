import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import WhatsAppLink from "@/components/contact/WhatsAppLink";
import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";
import {
  DESTINATION_GUIDES,
  getDestinationGuideBySlug,
} from "@/config/destination-guides.config";

type PageParams = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return DESTINATION_GUIDES.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { slug } = await params;
  const guide = getDestinationGuideBySlug(slug);
  if (!guide) return { title: "Destination" };

  const canonicalPath = `/destinations/${guide.slug}`;
  const fullUrl = `https://www.searchmyvacation.com${canonicalPath}`;

  return {
    title: guide.metaTitle,
    description: guide.metaDescription,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title: `${guide.metaTitle} | ${siteBrand.name}`,
      description: guide.metaDescription,
      url: fullUrl,
      siteName: siteBrand.name,
      type: "website",
      images: [{ url: guide.heroImage, alt: guide.heroAlt }],
    },
  };
}

function articleFor(word: string): "a" | "an" {
  return /^[aeiou]/i.test(word.trim()) ? "an" : "a";
}

export default async function DestinationDetailPage({ params }: PageParams) {
  const { slug } = await params;
  const guide = getDestinationGuideBySlug(slug);
  if (!guide) notFound();

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://www.searchmyvacation.com/" },
      { "@type": "ListItem", position: 2, name: "Destinations", item: "https://www.searchmyvacation.com/destinations" },
      { "@type": "ListItem", position: 3, name: guide.title, item: `https://www.searchmyvacation.com/destinations/${guide.slug}` },
    ],
  };

  const related = guide.relatedSlugs
    .map((s) => getDestinationGuideBySlug(s))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  const passportHref = `/journey-passport?destination=${encodeURIComponent(guide.title)}`;
  const whatsappHref = `${siteContact.whatsappHref}?text=${encodeURIComponent(
    `Hello Search My Vacation, I’d like to plan a ${guide.title} holiday.`
  )}`;

  return (
    <>
      <Header />
      <main className="bg-[#FAF7F1] text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
        />

        {/* Hero Banner */}
        <section className="relative overflow-hidden bg-[#231F1D] text-white">
          <Image
            src={guide.heroImage}
            alt={guide.heroAlt}
            fill
            priority
            fetchPriority="high"
            quality={75}
            sizes="100vw"
            className="object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[linear-gradient(180deg,rgba(26,20,16,0.55)_0%,rgba(26,20,16,0.88)_100%)]"
          />
          <Container className="relative z-10 py-14 sm:py-20">
            <nav aria-label="Breadcrumb" className="mb-5 text-xs text-white/75">
              <ol className="flex flex-wrap items-center gap-2">
                <li>
                  <Link href="/" className="hover:text-[#F5951C]">Home</Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link href="/destinations" className="hover:text-[#F5951C]">Destinations</Link>
                </li>
                <li aria-hidden="true">/</li>
                <li className="font-semibold text-[#F5951C]">{guide.title}</li>
              </ol>
            </nav>

            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F5951C]">
              {guide.regionLabel}
            </p>
            <h1 className="mt-3 max-w-3xl font-serif text-3xl font-normal leading-tight sm:text-5xl">
              {guide.headline}
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-white/90 sm:text-base">
              {guide.intro}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href={passportHref}
                className="inline-flex min-h-11 items-center rounded-full bg-[#F36523] px-6 py-2.5 text-sm font-bold text-white transition hover:bg-[#d95418]"
              >
                Plan {articleFor(guide.title)} {guide.title} Holiday <span aria-hidden="true" className="ml-2">→</span>
              </Link>
              <WhatsAppLink href={whatsappHref} compact />
              <Link
                href="/contact"
                className="inline-flex min-h-11 items-center rounded-full border border-white/30 px-5 py-2.5 text-sm font-semibold text-white transition hover:border-[#F5951C] hover:text-[#F5951C]"
              >
                Request Callback
              </Link>
            </div>
          </Container>
        </section>

        {/* Starting From Anchor & Highlights */}
        <Container className="py-12 sm:py-16 space-y-12">
          {typeof guide.startingFromLandInr === "number" && (
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] sm:p-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#F36523]">
                    Starting From (Indicative Land Journey)
                  </p>
                  <p className="mt-2 font-serif text-3xl font-bold text-[#231F1D] dark:text-white">
                    ₹{guide.startingFromLandInr.toLocaleString("en-IN")}
                    {guide.startingFromNightsLabel ? (
                      <span className="ml-2 text-base font-normal text-[#5B3712] dark:text-white/75">
                        · {guide.startingFromNightsLabel}
                      </span>
                    ) : null}
                  </p>
                  {guide.startingFromBasis && (
                    <p className="mt-1.5 text-xs font-medium text-[#5B3712] dark:text-[#F5951C]">
                      {guide.startingFromBasis}
                    </p>
                  )}
                  {guide.taxesNote && (
                    <p className="mt-2 text-xs leading-5 text-[#2A211C]/75 dark:text-white/70">
                      {guide.taxesNote}
                    </p>
                  )}
                </div>
                <Link
                  href={passportHref}
                  className="shrink-0 rounded-full bg-[#F5951C] px-5 py-2.5 text-center text-xs font-bold uppercase tracking-wider text-[#231F1D] transition hover:bg-[#e08515]"
                >
                  Customise This Journey
                </Link>
              </div>
            </section>
          )}

          {/* Best Time & Key Places */}
          <div className="grid gap-6 md:grid-cols-2">
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412]">
              <h2 className="font-serif text-2xl font-normal">Best Time to Visit</h2>
              <p className="mt-3 text-sm leading-7 text-[#2A211C]/85 dark:text-white/80">
                {guide.bestTime}
              </p>
            </section>
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412]">
              <h2 className="font-serif text-2xl font-normal">Key Places We Cover</h2>
              <ul className="mt-3 grid gap-2 text-sm text-[#2A211C]/85 dark:text-white/80 sm:grid-cols-2">
                {guide.keyPlaces.map((place) => (
                  <li key={place} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F36523]" />
                    <span>{place}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {/* Sample Day-by-Day Flow */}
          <section>
            <h2 className="font-serif text-2xl font-normal sm:text-3xl">
              Sample {guide.title} Journey Flow
            </h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {guide.sampleDays.map((item) => (
                <article
                  key={item.day}
                  className="rounded-2xl border border-[#e4d2b5] bg-white p-5 dark:border-white/10 dark:bg-[#161412]"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-[#F36523]">{item.day}</p>
                  <h3 className="mt-1 font-serif text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 text-xs leading-6 text-[#2A211C]/80 dark:text-white/75">
                    {item.summary}
                  </p>
                </article>
              ))}
            </div>
          </section>

          {/* Matching Traveller Stories */}
          {guide.storyLinks.length > 0 && (
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412]">
              <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#F36523]">
                Real Traveller Stories
              </p>
              <h2 className="mt-1 font-serif text-2xl font-normal">
                How Families Experienced {guide.title} With Us
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {guide.storyLinks.map((story) => (
                  <Link
                    key={story.slug}
                    href={`/traveller-stories/${story.slug}`}
                    className="rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-4 transition hover:border-[#F36523] dark:border-white/10 dark:bg-[#0E0D0C]"
                  >
                    <p className="text-xs font-semibold text-[#5B3712] dark:text-[#F5951C]">
                      {story.traveller}
                    </p>
                    <p className="mt-1 font-serif text-base font-medium">{story.title} →</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Practical FAQs */}
          <section>
            <h2 className="font-serif text-2xl font-normal sm:text-3xl">
              Practical Questions About {guide.title}
            </h2>
            <div className="mt-4 space-y-3">
              {guide.faqs.map((faq) => (
                <div
                  key={faq.question}
                  className="rounded-2xl border border-[#e4d2b5] bg-white p-5 dark:border-white/10 dark:bg-[#161412]"
                >
                  <h3 className="text-sm font-bold">{faq.question}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-[#2A211C]/80 dark:text-white/75">
                    {faq.answer}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Related Destinations */}
          {related.length > 0 && (
            <section>
              <h2 className="font-serif text-2xl font-normal">Related Destinations</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {related.map((rel) => (
                  <Link
                    key={rel.slug}
                    href={`/destinations/${rel.slug}`}
                    className="group overflow-hidden rounded-2xl border border-[#e4d2b5] bg-white transition hover:border-[#F36523] dark:border-white/10 dark:bg-[#161412]"
                  >
                    <div className="relative h-36">
                      <Image
                        src={rel.heroImage}
                        alt={rel.heroAlt}
                        fill
                        loading="lazy"
                        quality={75}
                        sizes="(max-width: 640px) 100vw, 33vw"
                        className="object-cover transition duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#F36523]">
                        {rel.regionLabel}
                      </p>
                      <p className="mt-1 font-serif text-lg font-medium">{rel.title} →</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
