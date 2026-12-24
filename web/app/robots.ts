import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Note: Do NOT disallow /_next/ so Googlebot can fetch JS/CSS/fonts for rendering.
        disallow: ["/portal/", "/my-journeys", "/api/", "/calendar-preview-2027"],
      },
    ],
    sitemap: "https://www.searchmyvacation.com/sitemap.xml",
  };
}
