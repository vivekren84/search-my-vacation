"use client";

import React from "react";
import { useCustomerAuth } from "@/context/CustomerAuthContext";

interface WishlistHeartButtonProps {
  slug: string;
  name: string;
  regionLabel: string;
  imageUrl: string;
  className?: string;
}

export function WishlistHeartButton({
  slug,
  name,
  regionLabel,
  imageUrl,
  className = "",
}: WishlistHeartButtonProps) {
  const { isWishlisted, toggleWishlist } = useCustomerAuth();
  const saved = isWishlisted(slug);

  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={saved ? `Remove ${name} from saved destinations` : `Save ${name} to wishlist`}
      title={saved ? "Saved to Wishlist" : "Save Destination"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleWishlist({
          destinationSlug: slug,
          destinationName: name,
          regionLabel,
          imageUrl,
        });
      }}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition ${
        saved
          ? "border-[#F36523] bg-[#F36523] text-white shadow-md"
          : "border-white/30 bg-black/45 text-white hover:border-[#F5951C] hover:bg-black/65"
      } ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill={saved ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={2}
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
        />
      </svg>
    </button>
  );
}
