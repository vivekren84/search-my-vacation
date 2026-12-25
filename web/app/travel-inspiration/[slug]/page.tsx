import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import { siteBrand } from "@/config/brand.config";
import {
  INSPIRATION_GUIDES,
  getInspirationGuideBySlug,
} from "@/config/inspiration-guides.config";

type PageParams = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return INSPIRATION_GUIDES.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { slug } = await params;
  const guide = getInspirationGuideBySlug(slug);
  if (!guide) return { title: "Travel Inspiration Guide" };

  const canonicalPath = `/travel-inspiration/${guide.slug}`;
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
      type: "article",
      images: [{ url: guide.heroImage, alt: guide.heroAlt }],
    },
  };
}

export default async function InspirationGuidePage({ params }: PageParams) {
  const { slug } = await params;
  const guide = getInspirationGuideBySlug(slug);
  if (!guide) notFound();

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: "https://www.searchmyvacation.com/" },
      { "@type": "ListItem", position: 2, name: "Travel Inspiration", item: "https://www.searchmyvacation.com/travel-inspiration" },
      { "@type": "ListItem", position: 3, name: guide.title, item: `https://www.searchmyvacation.com/travel-inspiration/${guide.slug}` },
    ],
  };

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: guide.title,
    description: guide.metaDescription,
    image: `https://www.searchmyvacation.com${guide.heroImage}`,
    datePublished: guide.publishedIso,
    dateModified: guide.publishedIso,
    author: { "@type": "Organization", name: "Search My Vacation" },
    publisher: { "@type": "Organization", name: "Search My Vacation" },
  };

  return (
    <>
      <Header />
      <main className="bg-[#FAF7F1] text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify([breadcrumbSchema, articleSchema]) }}
        />

        <section className="relative overflow-hidden bg-[#231F1D] text-white">
          <Image
            src={guide.heroImage}
            alt={guide.heroAlt}
            fill
            priority
            sizes="100vw"
            className="object-cover opacity-50"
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
                  <Link href="/travel-inspiration" className="hover:text-[#F5951C]">Travel Inspiration</Link>
                </li>
                <li aria-hidden="true">/</li>
                <li className="font-semibold text-[#F5951C]">{guide.title}</li>
              </ol>
            </nav>

            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F5951C]">
              {guide.eyebrow} · {guide.readTime}
            </p>
            <h1 className="mt-3 max-w-3xl font-serif text-3xl font-normal leading-tight sm:text-5xl">
              {guide.title}
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-white/90 sm:text-base">
              {guide.intro}
            </p>
          </Container>
        </section>

        <Container className="max-w-4xl py-12 sm:py-16 space-y-8">
          {guide.sections.map((section) => (
            <section
              key={section.heading}
              className="rounded-2xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412] sm:p-8"
            >
              <h2 className="font-serif text-2xl font-normal">{section.heading}</h2>
              <p className="mt-3 text-sm leading-7 text-[#2A211C]/85 dark:text-white/80">
                {section.body}
              </p>
            </section>
          ))}

          <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412] sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#F36523]">
              Continue Exploring
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {guide.relatedDestinations.map((dest) => (
                <Link
                  key={dest.slug}
                  href={`/destinations/${dest.slug}`}
                  className="inline-flex items-center rounded-full border border-[#F5951C] bg-[#FAF7F1] px-4 py-2 text-xs font-bold text-[#2A211C] transition hover:bg-[#F5951C] dark:bg-[#0E0D0C] dark:text-white dark:hover:text-[#231F1D]"
                >
                  {dest.label} →
                </Link>
              ))}
              {guide.extraLinks?.map((extra) => (
                <Link
                  key={extra.href}
                  href={extra.href}
                  className="inline-flex items-center rounded-full bg-[#F36523] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#d95418]"
                >
                  {extra.label}
                </Link>
              ))}
            </div>
          </section>
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
