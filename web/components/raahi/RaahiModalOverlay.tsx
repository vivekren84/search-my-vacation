"use client";

import React, { useEffect } from "react";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { isRaahiPublicEnabled } from "@/config/raahi.config";
import { RaahiPlannerExperience } from "./RaahiPlannerExperience";

export function RaahiModalOverlay() {
  const { isRaahiModalOpen, closeRaahiModal } = useCustomerAuth();
  const raahiVisible = isRaahiPublicEnabled();

  useEffect(() => {
    if (!isRaahiModalOpen || !raahiVisible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRaahiModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeRaahiModal, isRaahiModalOpen, raahiVisible]);

  if (!raahiVisible || !isRaahiModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Raahi TripFit Planner"
      className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-black/70 p-2 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeRaahiModal();
      }}
    >
      <div className="relative my-4 w-full max-w-6xl overflow-hidden rounded-3xl border border-[#e4d2b5] bg-[#FFFDFC] shadow-2xl dark:border-white/15 dark:bg-[#0E0D0C]">
        <RaahiPlannerExperience isModal onClose={closeRaahiModal} />
      </div>
    </div>
  );
}
