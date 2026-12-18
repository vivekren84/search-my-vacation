"use client";

import { useEffect, useState } from "react";

export interface PublicTestimonial {
  id: string;
  source: "google_business" | "google_form" | "manual";
  author_name: string;
  rating: number;
  published_text: string;
  destination_or_trip?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

interface VerifiedReviewsStripProps {
  limit?: number;
  allowShowMore?: boolean;
  title?: string;
  subtitle?: string;
}

export function VerifiedReviewsStrip({
  limit = 6,
  allowShowMore = false,
  title = "Verified Traveller Reviews",
  subtitle = "Direct reflections from guests who travelled with Search My Vacation.",
}: VerifiedReviewsStripProps) {
  const [reviews, setReviews] = useState<PublicTestimonial[]>([]);
  const [visibleCount, setVisibleCount] = useState(limit);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchLimit = allowShowMore ? 200 : limit;
    fetch(`/api/public/testimonials?limit=${fetchLimit}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.testimonials)) {
          setReviews(data.testimonials);
        }
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [limit, allowShowMore]);

  if (!loaded || reviews.length === 0) {
    return null;
  }

  const displayedReviews = allowShowMore ? reviews.slice(0, visibleCount) : reviews;

  return (
    <div className="mt-12 sm:mt-16 pt-10 border-t border-[#e4d2b5] dark:border-white/10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#986328] dark:text-[#F5951C]">
            Live Guest Feedback
          </p>
          <h3 className="mt-1 font-serif text-xl sm:text-2xl font-bold text-[#2A211C] dark:text-[#F5EFEA]">
            {title}
          </h3>
          <p className="mt-1 text-sm text-[#5B3712] dark:text-white/75">
            {subtitle}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {displayedReviews.map((review) => {
          const stars = "★".repeat(Math.max(1, Math.min(5, review.rating || 5)));
          const sourceLabel =
            review.source === "google_business"
              ? "Google Review"
              : review.source === "google_form"
              ? "Verified Guest Form"
              : "Guest Story";
          return (
            <article
              key={review.id}
              className="rounded-[1.5rem] border border-[#e4d2b5] bg-white p-6 shadow-[0_14px_34px_rgba(91,55,18,.07)] dark:border-white/10 dark:bg-[#161412] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-sm font-semibold text-[#F5951C]"
                    aria-label={`${review.rating} out of 5 stars`}
                  >
                    {stars}
                  </span>
                  <span className="rounded-full bg-[#FFF7EC] border border-[#e4d2b5] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#5B3712] dark:bg-white/10 dark:border-white/15 dark:text-[#F5951C]">
                    {sourceLabel}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#2A211C] dark:text-white/85">
                  &ldquo;{review.published_text}&rdquo;
                </p>
              </div>

              <div className="pt-3 border-t border-[#f0e4d2] dark:border-white/10 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#2A211C] dark:text-white">
                  {review.author_name}
                </span>
                {review.destination_or_trip && (
                  <span className="text-[#5B3712] dark:text-white/65 truncate max-w-[55%]">
                    {review.destination_or_trip}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {allowShowMore && reviews.length > visibleCount && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 12)}
            className="rounded-full border border-[#F36523] bg-[#FAF7F1] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F36523] transition hover:bg-[#F36523] hover:text-white dark:bg-[#1E1A17] dark:text-[#F5951C] dark:border-[#F5951C] dark:hover:bg-[#F36523] dark:hover:text-white"
          >
            Show More Reviews ({reviews.length - visibleCount} more)
          </button>
        </div>
      )}
    </div>
  );
}
