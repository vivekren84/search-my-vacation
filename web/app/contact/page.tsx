import type { Metadata } from "next";

import CallbackRequest from "@/components/contact/CallbackRequest";
import PhoneLinks from "@/components/contact/PhoneLinks";
import SiteAddress from "@/components/contact/SiteAddress";
import TrackedContactLink from "@/components/contact/TrackedContactLink";
import WhatsAppLink from "@/components/contact/WhatsAppLink";
import PublicPage from "@/components/layout/PublicPage";
import { siteContact } from "@/config/contact.config";

export const metadata: Metadata = {
  title: "Contact",
  description: "Tell us where you are in your travel planning, and we will help you take the next step.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  const whatsappHref = `${siteContact.whatsappHref}?text=Hello%20Search%20My%20Vacation%2C%20I%E2%80%99d%20like%20to%20talk%20about%20a%20journey.`;

  return (
    <PublicPage
      eyebrow="Contact Search My Vacation"
      title="Tell us where you are in your travel planning."
      intro="Whether you are ready to shape a journey or simply want to talk through an idea, we will help you take the next step."
    >
      <div className="layout-container layout-section">
        <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <section className="rounded-[2rem] bg-[#FFFDFC] p-[clamp(2rem,5vw,3.25rem)] text-center dark:border dark:border-white/10 dark:bg-[#161412]">
            <WhatsAppLink href={whatsappHref} className="mx-auto" />
            <div className="mt-10 space-y-8 text-[#2A211C] dark:text-[#F5EFEA]">
              <div>
                <h2 className="font-semibold text-[#2A211C] dark:text-white">Phone</h2>
                <PhoneLinks
                  className="mt-2 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-semibold text-[#2A211C] dark:text-white"
                  linkClassName="inline-flex min-h-11 items-center font-semibold text-[#2A211C] underline decoration-[#F5951C] underline-offset-4 dark:text-white"
                />
              </div>
              <div className="min-w-0">
                <h2 className="font-semibold text-[#2A211C] dark:text-white">Email</h2>
                <TrackedContactLink channel="email" className="mt-2 inline-flex min-h-11 max-w-full items-center break-all underline [overflow-wrap:anywhere] dark:text-white" href={siteContact.emailHref}>{siteContact.email}</TrackedContactLink>
                <p className="mt-3 leading-7 dark:text-white/75">We usually respond within four business hours.</p>
              </div>
              <div>
                <h2 className="font-semibold text-[#2A211C] dark:text-white">Visit us</h2>
                <SiteAddress className="mt-2 leading-7" />
              </div>
              <div>
                <h2 className="font-semibold text-[#2A211C] dark:text-white">Office visits</h2>
                <p className="mt-2 leading-7 dark:text-white/75">Available by prior appointment only<br/>Monday–Saturday • 10:00 AM–7:00 PM IST</p>
              </div>
            </div>
          </section>
          <CallbackRequest/>
        </div>
      </div>
    </PublicPage>
  );
}
