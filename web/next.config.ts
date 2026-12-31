import type { NextConfig } from "next";

const cspReportOnlyDirectives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://*.googletagmanager.com https://sdk.cashfree.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.googletagmanager.com https://*.google-analytics.com https://*.supabase.co https://*.google.com https://*.google.co.in https://*.g.doubleclick.net",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.google.com https://*.google.co.in https://*.g.doubleclick.net https://pagead2.googlesyndication.com https://*.supabase.co wss://*.supabase.co https://api.cashfree.com https://sandbox.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com https://geocoding-api.open-meteo.com https://api.open-meteo.com",
  "frame-src 'self' https://www.googletagmanager.com https://sdk.cashfree.com https://payments.cashfree.com https://payments-test.cashfree.com",
  "form-action 'self' https://payments.cashfree.com https://payments-test.cashfree.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.29.82"],
  serverExternalPackages: ["pdfkit"],
  async headers() {
    const baseHeaders = [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy-Report-Only", value: cspReportOnlyDirectives },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/portal/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/my-journeys/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/calendar-preview-2027/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];

    if (process.env.VERCEL_ENV === "preview") {
      baseHeaders.push({
        source: "/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      });
    }

    return baseHeaders;
  },
  async redirects() {
    return [
      // Permanent redirect of legacy /experiences paths to /travel-inspiration (R173-07).
      { source: "/experiences", destination: "/travel-inspiration", permanent: true },
      { source: "/experiences/:path*", destination: "/travel-inspiration", permanent: true },
      { source: "/logos/:path*", destination: "/brand/official/logo/original-supplied-lockup-espresso-bg.png", permanent: true },
      { source: "/brand/logos/:path*", destination: "/brand/official/logo/original-supplied-lockup-espresso-bg.png", permanent: true },
      { source: "/brand/icons/:path*", destination: "/brand/official/logo/icon-mark-transparent-2000px.png", permanent: true },
      { source: "/brand/master/smv-logo-horizontal-master.svg", destination: "/brand/official/logo/original-supplied-lockup-espresso-bg.png", permanent: true },
      { source: "/brand/social/:path*", destination: "/brand/official/logo/original-supplied-lockup-espresso-bg.png", permanent: true },
      { source: "/brand/exports/:path*", destination: "/brand/official/logo/icon-mark-transparent-2000px.png", permanent: true },
      { source: "/brand/preview/:path*", destination: "/brand/official/logo/icon-mark-transparent-2000px.png", permanent: true },
      { source: "/brand/favicon/favicon.svg", destination: "/brand/official/favicon/favicon.ico", permanent: true },
      { source: "/brand/favicon/favicon-16x16.png", destination: "/brand/official/favicon/favicon-16.png", permanent: true },
      { source: "/brand/favicon/favicon-32x32.png", destination: "/brand/official/favicon/favicon-32.png", permanent: true },
      { source: "/brand/favicon/apple-touch-icon.png", destination: "/brand/official/favicon/apple-touch-icon-180.png", permanent: true },
      { source: "/brand/favicon/app-icon-192.png", destination: "/brand/official/favicon/favicon-192.png", permanent: true },
      { source: "/brand/favicon/app-icon-512.png", destination: "/brand/official/app/app-icon-rounded-512.png", permanent: true },
    ];
  },
};

export default nextConfig;
