"use client";

import { sendGAEvent } from "@next/third-parties/google";

function isGaEnabled(): boolean {
  return typeof window !== "undefined" && Boolean(process.env.NEXT_PUBLIC_GA_ID?.trim());
}

export function trackGa4GenerateLead(params: {
  source: "journey_passport" | "callback_request";
  landingPage?: string;
  destinationSlug?: string;
}): void {
  if (!isGaEnabled()) return;
  try {
    sendGAEvent("event", "generate_lead", {
      lead_source: params.source,
      landing_page: params.landingPage || window.location.pathname,
      ...(params.destinationSlug ? { destination_slug: params.destinationSlug } : {}),
    });
  } catch {
    // Non-blocking analytics degradation
  }
}

export function trackGa4ContactClick(channel: "whatsapp" | "phone" | "email", href: string): void {
  if (!isGaEnabled()) return;
  try {
    sendGAEvent("event", "contact_click", {
      contact_channel: channel,
      link_url: href,
      landing_page: window.location.pathname,
    });
  } catch {
    // Non-blocking analytics degradation
  }
}
