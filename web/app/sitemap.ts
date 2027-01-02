import type { MetadataRoute } from "next";
import { DESTINATION_GUIDES } from "@/config/destination-guides.config";
import { INSPIRATION_GUIDES } from "@/config/inspiration-guides.config";
import { getApprovedTravellerJourneys } from "@/lib/traveller-stories/getTravellerJourneys";
import { isStoryIndexed } from "@/lib/traveller-stories/storyIndexPolicy";

const SITE_ORIGIN = "https://www.searchmyvacation.com";

const MONTH_INDEX: Record<string, number> = {
  january: 0,
  february: 1,
  march: 2,
  april: 3,
  may: 4,
  june: 5,
  july: 6,
  august: 7,
  september: 8,
  october: 9,
  november: 10,
  december: 11,
};

function storyLastModified(year: number, monthName: string): Date {
  const m = MONTH_INDEX[(monthName || "").trim().toLowerCase()];
  if (Number.isFinite(year) && year >= 2020 && typeof m === "number") {
    return new Date(Date.UTC(year, m, 28));
  }
  return new Date("2026-12-01T00:00:00.000Z");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const coreLastMod = new Date("2026-12-24T00:00:00.000Z");
  const legalLastMod = new Date("2026-12-24T00:00:00.000Z");
  const calendarLastMod = new Date("2026-12-20T00:00:00.000Z");

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${SITE_ORIGIN}/`, lastModified: coreLastMod, changeFrequency: "weekly", priority: 1.0 },
    { url: `${SITE_ORIGIN}/destinations`, lastModified: coreLastMod, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_ORIGIN}/travel-inspiration`, lastModified: coreLastMod, changeFrequency: "weekly", priority: 0.85 },
    { url: `${SITE_ORIGIN}/traveller-stories`, lastModified: coreLastMod, changeFrequency: "weekly", priority: 0.85 },
    { url: `${SITE_ORIGIN}/holidays-2027`, lastModified: calendarLastMod, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_ORIGIN}/journey-passport`, lastModified: coreLastMod, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_ORIGIN}/about`, lastModified: new Date("2026-08-04T00:00:00.000Z"), changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_ORIGIN}/contact`, lastModified: coreLastMod, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_ORIGIN}/privacy-policy`, lastModified: legalLastMod, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE_ORIGIN}/terms-and-conditions`, lastModified: legalLastMod, changeFrequency: "yearly", priority: 0.3 },
  ];

  const destinationEntries: MetadataRoute.Sitemap = DESTINATION_GUIDES.map((dest) => ({
    url: `${SITE_ORIGIN}/destinations/${dest.slug}`,
    lastModified: coreLastMod,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  const inspirationEntries: MetadataRoute.Sitemap = INSPIRATION_GUIDES.map((guide) => ({
    url: `${SITE_ORIGIN}/travel-inspiration/${guide.slug}`,
    lastModified: new Date(`${guide.publishedIso}T00:00:00.000Z`),
    changeFrequency: "monthly",
    priority: 0.75,
  }));

  const stories = await getApprovedTravellerJourneys().catch(() => []);
  const storyEntries: MetadataRoute.Sitemap = stories
    .filter((story) => isStoryIndexed(story.slug))
    .map((story) => ({
      url: `${SITE_ORIGIN}/traveller-stories/${story.slug}`,
      lastModified: storyLastModified(story.travelYear, story.travelMonth),
      changeFrequency: "monthly",
      priority: 0.75,
    }));

  return [...staticEntries, ...destinationEntries, ...inspirationEntries, ...storyEntries];
}
