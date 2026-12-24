import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import localFont from "next/font/local";
import Script from "next/script";
import { GoogleAnalytics } from "@next/third-parties/google";

import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";
import { ThemeProvider } from "@/context/ThemeContext";
import { CustomerAuthProvider } from "@/context/CustomerAuthContext";
import { RaahiModalOverlay } from "@/components/raahi/RaahiModalOverlay";
import { JourneySessionProvider } from "@/context/JourneySessionContext";
import { AmbientAudioProvider } from "@/context/AmbientAudioContext";
import { AmbientAudioPlayer } from "@/components/media/AmbientAudioPlayer";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
});

const poppins = Poppins({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-utility",
  weight: ["500", "600", "700"],
});

// Self-hosted editorial family, per the Search My Vacation Brand Identity
// Manual (Edition Two), Section 04. GFS Baskerville is regular-weight only —
// TeX Gyre Pagella supplies true (non-synthetic) bold, italic, and bold-italic
// cuts for the same "--font-editorial" application token, exactly as the
// approved asset package's README-FONTS.txt specifies. No external runtime
// font dependency; approved serif fallbacks apply if the local files fail.
const editorial = localFont({
  src: [
    { path: "../public/fonts/editorial/GFSBaskerville.otf", weight: "400", style: "normal" },
    { path: "../public/fonts/editorial/texgyrepagella-bold.otf", weight: "700", style: "normal" },
    { path: "../public/fonts/editorial/texgyrepagella-italic.otf", weight: "400", style: "italic" },
    { path: "../public/fonts/editorial/texgyrepagella-bolditalic.otf", weight: "700", style: "italic" },
  ],
  variable: "--font-editorial",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const deploymentHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL ?? "localhost:3000";
const metadataBase = new URL(deploymentHost.startsWith("localhost") ? `http://${deploymentHost}` : `https://${deploymentHost}`);

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: siteBrand.name,
    template: `%s | ${siteBrand.name}`,
  },
  description: siteBrand.tagline,
  applicationName: siteBrand.name,
  openGraph: {
    title: siteBrand.name,
    description: siteBrand.tagline,
    siteName: siteBrand.name,
    type: "website",
    images: [{ url: siteBrand.assets.openGraphImage, width: 1200, height: 630, alt: siteBrand.accessibleLabel }],
  },
  twitter: {
    card: "summary_large_image",
    title: siteBrand.name,
    description: siteBrand.tagline,
    images: [siteBrand.assets.openGraphImage],
  },
  icons: {
    icon: [
      { url: siteBrand.assets.favicon, sizes: "any", type: "image/x-icon" },
      { url: siteBrand.assets.favicon32, sizes: "32x32", type: "image/png" },
      { url: siteBrand.assets.favicon16, sizes: "16x16", type: "image/png" },
    ],
    shortcut: siteBrand.assets.favicon,
    apple: siteBrand.assets.appleTouchIcon,
  },
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "TravelAgency",
  name: siteBrand.name,
  url: "https://www.searchmyvacation.com",
  logo: "https://www.searchmyvacation.com/brand/official/logo/original-supplied-lockup-espresso-bg.png",
  description: siteBrand.tagline,
  email: siteContact.email,
  telephone: siteContact.primaryPhoneSchema,
  address: {
    "@type": "PostalAddress",
    streetAddress: siteContact.address.streetAddress,
    addressLocality: siteContact.address.locality,
    addressRegion: siteContact.address.region,
    postalCode: siteContact.address.postalCode,
    addressCountry: siteContact.address.countryCode,
  },
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "10:00",
      closes: "19:00",
    },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const googleAdsId = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID?.trim();
  const gaId = process.env.NEXT_PUBLIC_GA_ID?.trim();

  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth" className={`${inter.variable} ${poppins.variable} ${editorial.variable} h-full antialiased`}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=localStorage.getItem('smv_theme_preference')||'system';var t=p;if(p==='system'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen bg-background text-foreground">
        {gaId ? <GoogleAnalytics gaId={gaId} /> : null}
        {googleAdsId ? (
          <>
            <Script
              strategy="afterInteractive"
              src={`https://www.googletagmanager.com/gtag/js?id=${googleAdsId}`}
            />
            <Script
              id="google-ads-init"
              strategy="afterInteractive"
              dangerouslySetInnerHTML={{
                __html: `
                  window.dataLayer = window.dataLayer || [];
                  function gtag(){window.dataLayer.push(arguments);}
                  window.gtag = gtag;
                  gtag('js', new Date());
                  gtag('config', '${googleAdsId}');
                `,
              }}
            />
          </>
        ) : null}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }} />
        <ThemeProvider>
          <CustomerAuthProvider>
            <JourneySessionProvider>
              <AmbientAudioProvider>
                {children}
                <RaahiModalOverlay />
                <AmbientAudioPlayer />
              </AmbientAudioProvider>
            </JourneySessionProvider>
          </CustomerAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
