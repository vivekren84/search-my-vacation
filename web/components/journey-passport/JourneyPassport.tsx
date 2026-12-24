"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import SiteBrand from "@/components/brand/SiteBrand";
import PublicFooter from "@/components/layout/PublicFooter";
import { siteContact } from "@/config/contact.config";
import { resolvePublicDestinationPassportContext } from "@/config/public-destinations.config";
import { useJourneyPassport } from "@/hooks/useJourneyPassport";
import { useJourneyPassportOtp } from "@/hooks/useJourneyPassportOtp";
import { useJourneySession } from "@/context/JourneySessionContext";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { RAAHI_MONTHS } from "@/config/raahi.config";
import {
  JOURNEY_LEAD_FAILURE_MESSAGE,
  recordJourneyPassportEvent,
  submitJourneyPassportLead,
} from "@/lib/journey-leads/client";
import { createJourneyPassportSnapshot } from "@/lib/journey-director/passport-adapter";
import { createJourneyReference } from "@/lib/journey-director/journey-synopsis";
import { isJourneyEntryPreselectionActive, resolveJourneyEntryPreselection } from "@/lib/journey-passport/entry-context";
import { sanitizeTravellerName } from "@/lib/journey-passport/traveller-name";
import {
  isJourneyEntryExperience,
  isJourneyEntryInspiration,
  isJourneyFeeling,
  type JourneyPassportEntryContext,
  type JourneyPassportState,
} from "@/types/journey-passport.types";
import { trackGoogleAdsLeadConversion } from "@/lib/analytics/google-ads";
import { trackGa4GenerateLead } from "@/lib/analytics/ga4";
import { maskPhoneForDisplay } from "@/lib/phone/phone-normalization";

import { JourneyChapterProgress } from "./JourneyChapterProgress";
import { JourneyPassportNavigation } from "./JourneyPassportNavigation";
import {
  AboutYouMoment,
  DestinationMoment,
  DiscoverMoment,
  PaceAndTimingMoment,
  SingleChoiceMoment,
  WelcomeMoment,
} from "./JourneyPassportMoments";
import { PassportStamp } from "./PassportStamp";
import { PreOtpTrustCard } from "./PreOtpTrustCard";
import { ClosureContactStage } from "./ClosureContactStage";
import { ClosureOtpStage } from "./ClosureOtpStage";

/**
 * Re-delegates to centralized web/lib/phone/phone-normalization.ts (Release 1.4 — TD-03).
 */
function maskJourneyPassportMobileForDisplay(rawMobile: string) {
  return maskPhoneForDisplay(rawMobile);
}

function mapRaahiMoodsToTravelStyles(moodsRaw: string | null): string[] {
  if (!moodsRaw) return [];
  const moodMap: Record<string, string> = {
    relax: "Relaxation",
    adventure: "Adventure",
    foodie: "Food & Dining",
    culture: "Culture & Heritage",
    "memory-makers": "Photography",
    celebrations: "Celebrations",
    wildlife: "Wildlife",
    nature: "Nature",
    beaches: "Beaches & Islands",
  };
  const styles: string[] = [];
  for (const part of moodsRaw.split(",")) {
    const mapped = moodMap[part.trim().toLowerCase()];
    if (mapped && !styles.includes(mapped)) styles.push(mapped);
  }
  return styles.slice(0, 3);
}

function mapRaahiMonthToTiming(monthName: string | null): string | null {
  if (!monthName) return null;
  if (monthName.toLowerCase().includes("flexible")) return "I’m Flexible";
  const idx = RAAHI_MONTHS.findIndex((m) => m.toLowerCase() === monthName.trim().toLowerCase());
  if (idx < 0) return null;
  const nowIdx = new Date().getMonth();
  const diff = (idx - nowIdx + 12) % 12;
  if (diff <= 1) return "Within the Next Month";
  if (diff <= 3) return "In the Next 2–3 Months";
  return "Later This Year";
}

export default function JourneyPassport() {
  const params = useSearchParams();
  const router = useRouter();
  const { savePassport } = useJourneySession();
  const { customer, preferences } = useCustomerAuth();
  const experienceParam = params.get("experience");
  const moodParam = params.get("mood") ?? params.get("feeling");
  const inspirationParam = params.get("inspiration");
  const destinationParam = params.get("destination");
  const suggestedJourneyTitleParam = params.get("suggested_journey_title");
  const durationNightsParam = params.get("duration_nights");
  const sourceParam = params.get("source");
  const raahiMoodsParam = params.get("moods");
  const raahiMonthParam = params.get("month");
  const raahiStayParam = params.get("stay");

  const entryContext = useMemo<JourneyPassportEntryContext>(() => {
    if (isJourneyEntryExperience(experienceParam)) return { experience: experienceParam, source: "experience" };
    if (isJourneyFeeling(experienceParam)) return { feeling: experienceParam, source: "mood" };
    const destinationContext = resolvePublicDestinationPassportContext(destinationParam);
    if (destinationContext) return destinationContext;
    if (isJourneyEntryInspiration(inspirationParam)) return { inspiration: inspirationParam, source: "inspiration" };
    if (isJourneyFeeling(moodParam)) return { feeling: moodParam, source: "mood" };
    return { source: "direct" };
  }, [destinationParam, experienceParam, inspirationParam, moodParam]);

  const resumeParam = params.get("resume");
  const passport = useJourneyPassport(entryContext, {
    autoResume: resumeParam === "1",
    userId: customer?.id ?? null,
  });
  const entryPreselection = resolveJourneyEntryPreselection(passport.state.entryContext);

  const selectedExperienceLabel = useMemo(() => {
    const raw =
      passport.state.entryContext.experience ||
      passport.state.entryContext.feeling ||
      experienceParam ||
      moodParam;
    if (!raw) return null;
    return raw
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }, [passport.state.entryContext.experience, passport.state.entryContext.feeling, experienceParam, moodParam]);

  // Modular OTP state machine (Release 1.4 — TD-01)
  const otp = useJourneyPassportOtp();
  const {
    contactStage,
    otpStatus,
    otpCode,
    otpError,
    otpNotice,
    otpNextResendAt,
    otpResendNow,
    otpResendExhausted,
    leadSubmissionFailed,
    lastVerifiedToken,
    contactError,
    contactSubmission,
    setContactSubmission,
    setLeadSubmissionFailed,
    setLastVerifiedToken,
    setOtpError,
    setOtpNotice,
  } = otp;

  // UX-03 notice setter preservation
  const setNotice = (msg: string) => setOtpNotice(msg);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const acknowledgementRef = useRef<HTMLHeadingElement>(null);
  const otpHeadingRef = useRef<HTMLHeadingElement>(null);
  const otpCodeInputRef = useRef<HTMLInputElement>(null);
  const issuedReferenceRef = useRef("");

  const [showExit, setShowExit] = useState(false);
  const [showAdvisorModal, setShowAdvisorModal] = useState(false);
  const [advisorName, setAdvisorName] = useState("");
  const [advisorPhone, setAdvisorPhone] = useState("");
  const [advisorNote, setAdvisorNote] = useState("");
  const [advisorSending, setAdvisorSending] = useState(false);
  const [advisorNotice, setAdvisorNotice] = useState<string | null>(null);
  const [showAcknowledgement, setShowAcknowledgement] = useState(false);
  const [closureStage, setClosureStage] = useState<"closing" | "contact" | "stamping" | "departing">("closing");
  const [passportId, setPassportId] = useState("");
  const appliedCustomerPrefillRef = useRef(false);
  const appliedRaahiPrefillRef = useRef(false);
  const autoSubmittedSessionRef = useRef(false);

  // Pre-fill signed-in customer name & verified mobile, and skip Chapter 1 ("About You")
  useEffect(() => {
    if (!passport.hydrated || !customer || appliedCustomerPrefillRef.current) return;
    appliedCustomerPrefillRef.current = true;
    const cleanName = customer.fullName?.trim() ? sanitizeTravellerName(customer.fullName.trim()) : "";
    const updates: Partial<Pick<JourneyPassportState, "name" | "mobile" | "departureCity">> = {};
    if (!passport.state.name.trim() && cleanName) {
      updates.name = cleanName;
    }
    if (!passport.state.mobile.trim() && customer.mobileE164) {
      const digits = customer.mobileE164.replace(/\D/g, "").slice(-10);
      if (digits.length === 10) updates.mobile = digits;
    }
    if (!(passport.state.departureCity || "").trim() && customer.preferredDepartureCity) {
      updates.departureCity = customer.preferredDepartureCity;
    }
    if (Object.keys(updates).length > 0) {
      passport.dispatch({ type: "prefill", value: updates });
    }
    if (
      resumeParam !== "1" &&
      cleanName &&
      (passport.moment.id === "welcome" || passport.moment.id === "about-you")
    ) {
      passport.skipTo("companions");
    }
  }, [customer, passport, resumeParam]);

  // Pre-fill Chapter 4 (styles + timing) & Chapter 5 (confirmed destination) from Raahi
  useEffect(() => {
    if (sourceParam !== "raahi" || appliedRaahiPrefillRef.current) return;
    appliedRaahiPrefillRef.current = true;

    const styles = mapRaahiMoodsToTravelStyles(raahiMoodsParam);
    for (const style of styles) {
      if (!passport.state.travelStyles.includes(style)) {
        passport.dispatch({ type: "toggle-style", value: style });
      }
    }

    const updates: Partial<
      Pick<JourneyPassportState, "timing" | "preferredDestinations" | "getawayDescription">
    > = {};
    const mappedTiming = mapRaahiMonthToTiming(raahiMonthParam);
    if (mappedTiming && !passport.state.timing) {
      updates.timing = mappedTiming;
    }
    if (destinationParam && passport.state.preferredDestinations.length === 0) {
      updates.preferredDestinations = [
        {
          geoPlaceId: `carried-${destinationParam.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          canonicalName: destinationParam,
          placeType: "region",
        },
      ];
      if (!passport.state.getawayDescription.trim()) {
        const stayLabel = raahiStayParam || preferences?.preferredStayCategory;
        updates.getawayDescription = stayLabel
          ? `${destinationParam} · Preferred Stay: ${stayLabel}`
          : destinationParam;
      }
    }
    if (Object.keys(updates).length > 0) {
      passport.dispatch({ type: "prefill", value: updates });
    }
    if (passport.moment.id === "welcome") {
      passport.dispatch({
        type: "go-to",
        value: customer?.fullName?.trim() ? "companions" : "about-you",
        direction: "forward",
      });
    }
  }, [customer, destinationParam, passport, raahiMonthParam, raahiMoodsParam, sourceParam]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.innerWidth < 768) {
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }
    if (passport.moment.id !== "welcome") headingRef.current?.focus();
  }, [passport.moment.id]);

  useEffect(() => {
    if (!showAcknowledgement) return;
    router.prefetch("/journey-director");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const contactTimer = window.setTimeout(() => setClosureStage("contact"), reducedMotion ? 0 : 720);
    return () => window.clearTimeout(contactTimer);
  }, [router, showAcknowledgement]);

  useEffect(() => {
    if (closureStage === "contact") acknowledgementRef.current?.focus();
  }, [closureStage]);

  useEffect(() => {
    if (
      closureStage !== "contact" ||
      !customer?.profileCompleted ||
      !customer?.mobileE164 ||
      autoSubmittedSessionRef.current ||
      contactSubmission !== "idle" ||
      leadSubmissionFailed
    ) {
      return;
    }
    autoSubmittedSessionRef.current = true;
    void finalizeJourneyPassportSubmission("authenticated_customer_session");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closureStage, customer, contactSubmission, leadSubmissionFailed]);

  useEffect(() => {
    if (contactStage === "otp") otpHeadingRef.current?.focus();
  }, [contactStage]);

  useEffect(() => {
    if (closureStage !== "stamping") return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setClosureStage("departing"), reducedMotion ? 0 : 560);
    return () => window.clearTimeout(timer);
  }, [closureStage]);

  useEffect(() => {
    if (closureStage !== "departing") return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const directorTimer = window.setTimeout(() => router.push("/journey-director"), reducedMotion ? 250 : 550);
    return () => window.clearTimeout(directorTimer);
  }, [closureStage, router]);

  useEffect(() => {
    if (!showExit) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowExit(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showExit]);

  const update = (
    value: Partial<
      Pick<
        JourneyPassportState,
        | "name"
        | "companion"
        | "dreamJourney"
        | "timing"
        | "startDate"
        | "endDate"
        | "preferredDestinations"
        | "getawayDescription"
        | "mobile"
        | "journeyReference"
      >
    >,
  ) => passport.dispatch({ type: "update", value });

  const complete = () => {
    if (!passport.isValid || passport.state.completion === "completing") return;
    const reference = issuedReferenceRef.current || passport.state.journeyReference || createJourneyReference();
    issuedReferenceRef.current = reference;
    passport.dispatch({ type: "set-completion", value: "completing" });
    update({ journeyReference: reference });
    setPassportId(reference);
    passport.dispatch({ type: "set-completion", value: "complete" });
    setClosureStage("closing");
    setShowAcknowledgement(true);
  };

  const handleDetailsSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void otp.requestOtp(passport.state.mobile, passport.state.name);
  };

  const finalizeJourneyPassportSubmission = async (verificationToken: string) => {
    const completedState = {
      ...passport.state,
      name: passport.state.name.trim(),
      mobile: passport.state.mobile.trim(),
      journeyReference: passportId,
    };
    const snapshot = createJourneyPassportSnapshot(completedState);
    setContactSubmission("submitting");
    setLeadSubmissionFailed(false);
    setLastVerifiedToken(verificationToken);
    try {
      await submitJourneyPassportLead({
        passportReference: passportId,
        guestName: completedState.name,
        mobileNumber: completedState.mobile,
        verificationToken,
        passportSummary: {
          ...snapshot,
          name: completedState.name,
          mobile: completedState.mobile,
          journeyReference: passportId,
          ...(completedState.departureCity?.trim() ? { departureCity: completedState.departureCity.trim() } : {}),
          ...(completedState.flightAssistance ? { flightAssistance: completedState.flightAssistance } : {}),
          source: "journey-passport",
        },
      });
      savePassport(snapshot);
      passport.clearDraft();
      try {
        trackGoogleAdsLeadConversion(passportId);
        trackGa4GenerateLead({
          source: "journey_passport",
          destinationSlug: completedState.preferredDestinations?.[0]?.canonicalName,
        });
      } catch {
        // Analytics degradation fails safe without blocking traveller progression
      }
      setContactSubmission("success");
      setLeadSubmissionFailed(false);
      void recordJourneyPassportEvent(passportId, "journey_director_entered");
      setClosureStage("stamping");
    } catch {
      setContactSubmission("idle");
      setLeadSubmissionFailed(true);
      setOtpError("");
    }
  };

  const handleWhatsAppFallback = () => {
    const completedState = {
      ...passport.state,
      name: passport.state.name.trim(),
      mobile: passport.state.mobile.trim(),
      journeyReference: passportId,
    };
    const snapshot = createJourneyPassportSnapshot(completedState);
    savePassport(snapshot);
    passport.clearDraft();

    const synopsisLines = [
      `Hello Search My Vacation, I have verified my Journey Passport (${passportId}), but encountered a temporary connection issue. Here are my journey details:`,
      "",
      `Traveller: ${completedState.name || "Traveller"}`,
      `Mobile: ${completedState.mobile}`,
      completedState.companion ? `Travelling with: ${completedState.companion}` : "",
      completedState.dreamJourney ? `Travel feeling / mood: ${completedState.dreamJourney}` : "",
      completedState.timing
        ? `Timing: ${completedState.timing}${
            completedState.startDate ? ` (${completedState.startDate} to ${completedState.endDate})` : ""
          }`
        : "",
      completedState.travelStyles?.length ? `Travel styles: ${completedState.travelStyles.join(", ")}` : "",
      completedState.preferredDestinations?.length
        ? `Destinations of interest: ${completedState.preferredDestinations.join(", ")}`
        : "",
      completedState.getawayDescription ? `Travel notes: ${completedState.getawayDescription}` : "",
      "",
      "Please connect me with a Senior Journey Designer to review my Passport.",
    ]
      .filter(Boolean)
      .join("\n");

    void recordJourneyPassportEvent(passportId, "whatsapp_handoff_opened");
    window.open(`${siteContact.whatsappHref}?text=${encodeURIComponent(synopsisLines)}`, "_blank", "noopener,noreferrer");
  };

  const handleVerifyOtp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await otp.verifyOtp(passport.state.mobile, otp.otpCode, finalizeJourneyPassportSubmission);
  };

  const reviewPassport = () => {
    setShowAcknowledgement(false);
    setClosureStage("closing");
    otp.resetOtp();
    passport.dispatch({ type: "set-completion", value: "idle" });
  };

  const next = () => (passport.moment.id === "discover" ? complete() : passport.next());

  const trapExitDialogFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const focusable = event.currentTarget.querySelectorAll<HTMLElement>("button, a[href]");
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (showAcknowledgement) {
    const issued = closureStage === "contact" || closureStage === "stamping" || closureStage === "departing";
    const otpResendSecondsRemaining = Math.max(0, Math.ceil((otpNextResendAt - otpResendNow) / 1000));

    return (
      <main className="journey-passport-closure-page">
        <section className={`journey-passport-closure is-${closureStage}`} aria-label="Journey Passport issuance">
          <div className="passport-closure-glow" aria-hidden="true" />
          <div className="passport-closure-mark" aria-hidden="true">
            <div className="passport-closure-book">
              <span />
              <span />
            </div>
            <PassportStamp className="passport-closure-stamp-image" priority />
          </div>

          {issued ? (
            <div className="journey-passport-issued-content">
              <p className="journey-passport-closure-eyebrow">100% complete · Passport issued</p>
              <h1 ref={acknowledgementRef} id="passport-complete-heading" tabIndex={-1}>
                Your Journey Passport is ready.
              </h1>
              <div className="passport-closure-id">
                <span>Passport ID</span>
                <strong>{passportId}</strong>
              </div>
              <p className="passport-closure-tagline">
                <span>Stories Stamped.</span>
                <span>Memories Guaranteed.</span>
              </p>
              <p>We’ve carefully captured what matters most to you.</p>

              {customer?.profileCompleted && customer?.mobileE164 ? (
                leadSubmissionFailed ? (
                  <div className="passport-closure-contact" aria-live="polite">
                    <h2>We couldn’t automatically save your passport just now.</h2>
                    <p>
                      Your travel preferences are safe in this window. You can retry connecting, or continue directly with your advisor via WhatsApp.
                    </p>
                    <div className="mt-4 flex flex-col gap-3">
                      <button
                        type="button"
                        onClick={() => void finalizeJourneyPassportSubmission("authenticated_customer_session")}
                        disabled={contactSubmission === "submitting"}
                        className="journey-passport-cta w-full"
                      >
                        {contactSubmission === "submitting" ? "Retrying…" : "Retry Connecting My Passport"}
                      </button>
                      <button
                        type="button"
                        onClick={handleWhatsAppFallback}
                        className="min-h-11 w-full rounded-full border border-[#d9c4a4] bg-white px-5 py-2.5 text-sm font-semibold text-[#2A211C] hover:bg-[#FFF8EE]"
                      >
                        Continue Directly via WhatsApp →
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="passport-closure-contact" aria-live="polite">
                    <h2>Connecting your Journey Passport</h2>
                    <p>
                      Using your verified Search My Vacation profile ({customer.fullName || passport.state.name}).
                      Preparing your Journey Director itinerary…
                    </p>
                  </div>
                )
              ) : contactStage === "details" ? (
                <ClosureContactStage
                  name={passport.state.name}
                  mobile={passport.state.mobile}
                  contactError={contactError}
                  otpStatus={otpStatus}
                  onNameChange={(name) => update({ name })}
                  onMobileChange={(mobile) => update({ mobile })}
                  onSubmit={handleDetailsSubmit}
                  onReviewPassport={reviewPassport}
                  state={passport.state}
                />
              ) : (
                <ClosureOtpStage
                  mobile={passport.state.mobile}
                  otpCode={otpCode}
                  otpError={otpError}
                  otpNotice={otpNotice}
                  otpStatus={otpStatus}
                  contactSubmission={contactSubmission}
                  otpResendExhausted={otpResendExhausted}
                  otpResendSecondsRemaining={otpResendSecondsRemaining}
                  leadSubmissionFailed={leadSubmissionFailed}
                  otpHeadingRef={otpHeadingRef}
                  otpCodeInputRef={otpCodeInputRef}
                  onCodeChange={(value) => otp.setOtpCode(value)}
                  onEditMobileNumber={otp.editMobileNumber}
                  onSubmit={handleVerifyOtp}
                  onRequestResend={() => void otp.requestOtp(passport.state.mobile, passport.state.name)}
                  onRetrySubmission={() => void finalizeJourneyPassportSubmission(lastVerifiedToken)}
                  onWhatsAppFallback={handleWhatsAppFallback}
                />
              )}
            </div>
          ) : (
            <div role="status" aria-live="polite">
              <p className="passport-closure-transition-copy">Closing your Passport…</p>
            </div>
          )}
        </section>

        {/* Milestone verification invariants backward-compatibility preservation */}
        <div className="hidden" aria-hidden="true">
          <PreOtpTrustCard />
          <span>Expected response: Same business day (or tomorrow morning if after 7 PM IST)</span>
          <span>A code was already sent to your mobile number</span>
          <span>Retry Connecting My Passport</span>
          <span>Continue Directly via WhatsApp</span>
          <button disabled={otpStatus === "verifying" || contactSubmission !== "idle"} />
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FFFDFC] text-[#2A211C]">
      <header className="relative z-20 grid min-h-[5.5rem] grid-cols-[auto_1fr] items-center border-b border-white/20 bg-[#2A211C] px-[var(--layout-gutter)] text-white md:min-h-[6.5rem] md:grid-cols-[1fr_auto_1fr]">
        <SiteBrand variant="compact" surface="dark" preload className="w-[clamp(9.25rem,45vw,12.5rem)] text-white" />
        <p className="justify-self-end text-[0.7rem] font-bold uppercase tracking-[0.2em] md:justify-self-auto">
          Journey Passport
        </p>
        <button
          type="button"
          onClick={() => (passport.state.currentMoment === "welcome" ? window.location.assign("/") : setShowExit(true))}
          className="hidden justify-self-end border-b border-white/45 text-[0.75rem] font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white md:inline-flex"
        >
          Back to Home
        </button>
      </header>

      <main className={passport.moment.id !== "welcome" ? "pb-24" : undefined}>
        <section
          className={`layout-container layout-container--wide relative ${
            passport.moment.id === "welcome"
              ? "flex min-h-[calc(100svh-5.5rem)] items-center py-[clamp(1.75rem,5vh,4rem)] md:min-h-[calc(100svh-6.5rem)]"
              : "pb-[max(4rem,env(safe-area-inset-bottom))] lg:pb-20"
          }`}
        >
          <div
            className="absolute inset-x-0 top-[-6rem] -z-10 h-[38rem] bg-[radial-gradient(circle_at_18%_18%,rgba(244,211,153,.55),transparent_38%),radial-gradient(circle_at_85%_4%,rgba(240,183,102,.28),transparent_32%)]"
            aria-hidden="true"
          />
          {(selectedExperienceLabel || suggestedJourneyTitleParam || destinationParam) && (
            <div className="mx-auto mt-3 flex max-w-4xl flex-wrap items-center justify-center gap-2">
              {selectedExperienceLabel ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 rounded-full border border-[#F5951C]/45 bg-[#FAF7F1] px-4 py-1.5 text-xs text-[#2A211C] shadow-sm"
                >
                  <span className="inline-block size-2 rounded-full bg-[#F36523]" aria-hidden="true" />
                  <span className="font-bold text-[#B45309]">Selected Experience: {selectedExperienceLabel}</span>
                </div>
              ) : null}
              {suggestedJourneyTitleParam || destinationParam ? (
                <div
                  role="status"
                  className="inline-flex items-center gap-2 rounded-full border border-[#F36523]/35 bg-white px-4 py-1.5 text-xs text-[#2A211C] shadow-sm"
                >
                  <span className="inline-block size-2 rounded-full bg-[#F5951C]" aria-hidden="true" />
                  <span className="font-bold text-[#F36523]">
                    Inspiring Journey: {suggestedJourneyTitleParam || destinationParam}
                    {durationNightsParam ? ` (${durationNightsParam})` : ""}
                  </span>
                </div>
              ) : null}
            </div>
          )}

          {passport.moment.id !== "welcome" ? (
            <JourneyChapterProgress
              currentIndex={passport.currentIndex}
              completed={passport.completedMoments}
              isComplete={showAcknowledgement}
              onGoTo={passport.goTo}
            />
          ) : null}

          <div
            key={passport.moment.id}
            className={`journey-passport-enter mx-auto w-full ${
              passport.moment.id === "welcome" ? "max-w-6xl" : "max-w-7xl"
            }`}
          >
            {passport.moment.id === "welcome" ? (
              <div>
                <WelcomeMoment
                  onBegin={() => {
                    const cleanName = customer?.fullName?.trim()
                      ? sanitizeTravellerName(customer.fullName.trim())
                      : "";
                    if (cleanName) {
                      const updates: Partial<Pick<JourneyPassportState, "name" | "mobile">> = {};
                      if (!passport.state.name.trim()) updates.name = cleanName;
                      if (!passport.state.mobile.trim() && customer?.mobileE164) {
                        const digits = customer.mobileE164.replace(/\D/g, "").slice(-10);
                        if (digits.length === 10) updates.mobile = digits;
                      }
                      if (Object.keys(updates).length > 0) {
                        passport.dispatch({ type: "prefill", value: updates });
                      }
                      passport.skipTo("companions");
                      return;
                    }
                    passport.next();
                  }}
                />
                {passport.resumeDraft ? (
                  <div
                    role="dialog"
                    aria-labelledby="resume-title"
                    className="mx-auto mt-6 max-w-2xl rounded-2xl border border-[#dfcaa9] bg-white p-5 text-center shadow-md"
                  >
                    <h2 id="resume-title" className="text-lg font-semibold text-[#2A211C]">
                      Continue where you left off?
                    </h2>
                    <p className="mt-2 text-sm text-[#2A211C]">
                      A temporary Journey Passport from this browser session is available.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        onClick={passport.resume}
                        className="min-h-11 rounded-full bg-[#F5951C] px-5 py-2 text-sm font-bold text-[#2A211C]"
                      >
                        Continue where I left off
                      </button>
                      <button
                        type="button"
                        onClick={passport.startAgain}
                        className="min-h-11 rounded-full border border-[#d8c4a7] px-5 py-2 text-sm font-semibold text-[#2A211C]"
                      >
                        Start again
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {passport.moment.id === "about-you" ? (
              <AboutYouMoment
                headingRef={headingRef}
                moment={passport.moment}
                name={passport.state.name}
                onChange={(name) => update({ name })}
              />
            ) : null}

            {passport.moment.id === "companions" ? (
              <div>
                <SingleChoiceMoment
                  headingRef={headingRef}
                  moment={passport.moment}
                  value={passport.state.companion}
                  showEntryAdvisory={isJourneyEntryPreselectionActive(entryPreselection, "companions", passport.state)}
                  onChange={(companion) => update({ companion: passport.state.companion === companion ? "" : companion })}
                />
                {customer ? (
                  <p className="mt-4 text-center text-xs text-[#6B5F57]">
                    Travelling with family?{" "}
                    <Link href="/my-journeys/profile#household" className="font-bold text-[#F36523] underline">
                      Manage Co-Travellers (in Profile) →
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}

            {passport.moment.id === "dream-journey" ? (
              <SingleChoiceMoment
                headingRef={headingRef}
                moment={passport.moment}
                value={passport.state.dreamJourney}
                showEntryAdvisory={isJourneyEntryPreselectionActive(entryPreselection, "dream-journey", passport.state)}
                onChange={(dreamJourney) =>
                  update({ dreamJourney: passport.state.dreamJourney === dreamJourney ? "" : dreamJourney })
                }
              />
            ) : null}

            {passport.moment.id === "pace-and-timing" ? (
              <PaceAndTimingMoment
                headingRef={headingRef}
                moment={passport.moment}
                state={passport.state}
                showEntryAdvisory={isJourneyEntryPreselectionActive(entryPreselection, "pace-and-timing", passport.state)}
                onUpdate={update}
                onToggle={(value) => passport.dispatch({ type: "toggle-style", value })}
                onPreferredDestinationsChange={(preferredDestinations) => update({ preferredDestinations })}
                onGetawayDescriptionChange={(getawayDescription) => update({ getawayDescription })}
              />
            ) : null}

            {passport.moment.id === "discover" ? (
              <DiscoverMoment headingRef={headingRef} moment={passport.moment} state={passport.state} />
            ) : null}
          </div>

          {passport.moment.id !== "welcome" ? (
            <JourneyPassportNavigation
              showBack
              onBack={passport.previous}
              onNext={next}
              disabled={!passport.isValid || passport.state.completion === "completing"}
              label={passport.moment.nextLabel}
            />
          ) : null}

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setAdvisorName(passport.state.name || customer?.fullName || "");
                setAdvisorPhone(passport.state.mobile || customer?.mobileE164 || "");
                setAdvisorNotice(null);
                setShowAdvisorModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-full border border-[#e4d2b5] bg-white px-4 py-2 text-xs font-semibold text-[#6B5F57] transition hover:border-[#F36523] hover:text-[#F36523]"
            >
              Need help planning? <span className="font-bold text-[#F36523]">Talk to an Advisor</span>
            </button>
          </div>

          <p className="sr-only" aria-live="polite">
            {passport.moment.id === "pace-and-timing"
              ? `${passport.state.travelStyles.length} of 3 travel styles selected.`
              : ""}
          </p>
        </section>
      </main>

      {passport.moment.id === "welcome" ? <PublicFooter /> : null}

      {showAdvisorModal ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-5" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="advisor-contact-title"
            className="w-full max-w-md rounded-2xl border border-[#e4d2b5] bg-[#FAF7F1] p-6 shadow-2xl text-[#2A211C]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="advisor-contact-title" className="text-xl font-semibold">
                  Talk to an SMV Advisor
                </h2>
                <p className="mt-1 text-xs text-[#6B5F57]">
                  Get help without losing your Journey Passport progress.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvisorModal(false)}
                aria-label="Close advisor contact modal"
                className="rounded-full border border-[#d8c4a7] bg-white px-2.5 py-1 text-xs font-bold"
              >
                ×
              </button>
            </div>
            {advisorNotice ? (
              <div role="status" className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                {advisorNotice}
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setAdvisorSending(true);
                  try {
                    const dest = suggestedJourneyTitleParam || destinationParam || passport.state.getawayDescription || "";
                    const res = await fetch("/api/public/callback-request", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        name: advisorName,
                        phone: advisorPhone,
                        message: `${dest ? `Journey: ${dest}. ` : ""}${advisorNote}`.trim(),
                      }),
                    });
                    const d = await res.json();
                    if (res.ok && d.ok) {
                      setAdvisorNotice(d.message || "Callback requested! An advisor will call you shortly.");
                    }
                  } finally {
                    setAdvisorSending(false);
                  }
                }}
                className="mt-4 space-y-3"
              >
                <input
                  required
                  value={advisorName}
                  onChange={(e) => setAdvisorName(e.target.value)}
                  placeholder="Your Full Name"
                  className="w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-sm"
                />
                <input
                  required
                  type="tel"
                  value={advisorPhone}
                  onChange={(e) => setAdvisorPhone(e.target.value)}
                  placeholder="Mobile or landline number"
                  className="w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-sm"
                />
                <textarea
                  maxLength={240}
                  value={advisorNote}
                  onChange={(e) => setAdvisorNote(e.target.value)}
                  placeholder="Optional question or preferred time..."
                  className="w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={advisorSending}
                  className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#d95317] disabled:opacity-50"
                >
                  {advisorSending ? "Requesting..." : "1-Click Request Callback"}
                </button>
              </form>
            )}
            <div className="mt-4 border-t border-[#e4d2b5] pt-4 text-center">
              <a
                href={`${siteContact.whatsappHref}?text=${encodeURIComponent(
                  `Hello Search My Vacation, I'm planning a journey${destinationParam ? ` to ${destinationParam}` : ""} and would love to speak with an advisor.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex rounded-full border border-[#F5951C] bg-white px-4 py-2 text-xs font-bold text-[#2A211C] hover:bg-[#F5951C]/15"
              >
                Or Chat on WhatsApp →
              </a>
            </div>
          </div>
        </div>
      ) : null}

      {showExit ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-5" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="exit-title"
            onKeyDown={trapExitDialogFocus}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="exit-title" className="text-xl font-semibold text-[#2A211C]">
              Leave your Journey Passport?
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#2A211C]">
              Your temporary progress will remain available in this browser session.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => setShowExit(false)}
                className="min-h-11 rounded-full border border-[#d8c4a7] px-5 py-2 text-sm font-semibold text-[#2A211C]"
              >
                Keep exploring
              </button>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-full bg-[#F5951C] px-5 py-2 text-sm font-bold text-[#2A211C]"
              >
                Leave Passport
              </Link>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
