"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { SessionIdleGuard } from "@/components/portal/SessionIdleGuard";
import { purgeAllJourneyPassportDrafts } from "@/hooks/useJourneyPassport";
import type { CustomerAccountRecord, CustomerFamilyPreferences } from "@/lib/customer-auth/types";
import type { WishlistItem } from "@/lib/customer-journeys/types";

export type AuthModalTab = "signin" | "signup" | "complete_mobile";

const GUEST_WISHLIST_STORAGE_KEY = "smv_guest_wishlist";

interface CustomerAuthContextValue {
  customer: CustomerAccountRecord | null;
  pendingMobileVerification: boolean;
  preferences: CustomerFamilyPreferences | null;
  wishlist: WishlistItem[];
  isWishlisted: (slug: string) => boolean;
  toggleWishlist: (item: WishlistItem) => Promise<void>;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  isRaahiModalOpen: boolean;
  openRaahiModal: () => void;
  closeRaahiModal: () => void;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue>({
  customer: null,
  pendingMobileVerification: false,
  preferences: null,
  wishlist: [],
  isWishlisted: () => false,
  toggleWishlist: async () => {},
  isLoading: true,
  isAuthModalOpen: false,
  authModalTab: "signin",
  openAuthModal: () => {},
  closeAuthModal: () => {},
  isRaahiModalOpen: false,
  openRaahiModal: () => {},
  closeRaahiModal: () => {},
  refreshSession: async () => {},
  signOut: async () => {},
});

function readGuestWishlist(): WishlistItem[] {
  try {
    const raw = localStorage.getItem(GUEST_WISHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestWishlist(items: WishlistItem[]) {
  try {
    localStorage.setItem(GUEST_WISHLIST_STORAGE_KEY, JSON.stringify(items));
  } catch {}
}

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<CustomerAccountRecord | null>(null);
  const [pendingMobileVerification, setPendingMobileVerification] = useState(false);
  const [preferences, setPreferences] = useState<CustomerFamilyPreferences | null>(null);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>("signin");
  const [isRaahiModalOpen, setIsRaahiModalOpen] = useState(false);

  const syncWishlistAfterAuth = useCallback(async () => {
    const guestItems = readGuestWishlist();
    if (guestItems.length > 0) {
      const mergeRes = await fetch("/api/customer/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mergeItems: guestItems }),
      });
      if (mergeRes.ok) {
        const mergeData = await mergeRes.json();
        setWishlist(Array.isArray(mergeData.items) ? mergeData.items : []);
        try {
          localStorage.removeItem(GUEST_WISHLIST_STORAGE_KEY);
        } catch {}
        return;
      }
    }
    const res = await fetch("/api/customer/wishlist", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setWishlist(Array.isArray(data.items) ? data.items : []);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/customer/auth/session", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.pendingMobileVerification) {
        setPendingMobileVerification(true);
        setCustomer(null);
        setPreferences(null);
        setWishlist(readGuestWishlist());
      } else if (data.authenticated && data.customer) {
        setPendingMobileVerification(false);
        setCustomer(data.customer);
        setPreferences(data.preferences ?? null);
        await syncWishlistAfterAuth();
        if (!data.customer.profileCompleted || !data.customer.mobileE164) {
          setAuthModalTab("complete_mobile");
          setIsAuthModalOpen(true);
        }
      } else {
        setPendingMobileVerification(false);
        setCustomer(null);
        setPreferences(null);
        setWishlist(readGuestWishlist());
      }
    } catch {
      setWishlist(readGuestWishlist());
    } finally {
      setIsLoading(false);
    }
  }, [syncWishlistAfterAuth]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const isWishlisted = useCallback(
    (slug: string) => {
      const normalized = slug.trim().toLowerCase();
      return wishlist.some((i) => i.destinationSlug.toLowerCase() === normalized);
    },
    [wishlist]
  );

  const toggleWishlist = useCallback(
    async (item: WishlistItem) => {
      const slug = item.destinationSlug.trim().toLowerCase();
      const exists = wishlist.some((i) => i.destinationSlug.toLowerCase() === slug);

      if (!customer) {
        const next = exists
          ? wishlist.filter((i) => i.destinationSlug.toLowerCase() !== slug)
          : [{ ...item, destinationSlug: slug }, ...wishlist];
        setWishlist(next);
        writeGuestWishlist(next);
        return;
      }

      if (exists) {
        setWishlist((prev) => prev.filter((i) => i.destinationSlug.toLowerCase() !== slug));
        await fetch(`/api/customer/wishlist?slug=${encodeURIComponent(slug)}`, { method: "DELETE" });
      } else {
        const res = await fetch("/api/customer/wishlist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ item: { ...item, destinationSlug: slug } }),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.items)) setWishlist(data.items);
        }
      }
    },
    [customer, wishlist]
  );

  const openAuthModal = useCallback((tab: AuthModalTab = "signin") => {
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const openRaahiModal = useCallback(() => {
    setIsRaahiModalOpen(true);
  }, []);

  const closeRaahiModal = useCallback(() => {
    setIsRaahiModalOpen(false);
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/customer/auth/session", { method: "DELETE" }).catch(() => {});
    purgeAllJourneyPassportDrafts();
    setPendingMobileVerification(false);
    setCustomer(null);
    setPreferences(null);
    setWishlist(readGuestWishlist());
  }, []);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        pendingMobileVerification,
        preferences,
        wishlist,
        isWishlisted,
        toggleWishlist,
        isLoading,
        isAuthModalOpen,
        authModalTab,
        openAuthModal,
        closeAuthModal,
        isRaahiModalOpen,
        openRaahiModal,
        closeRaahiModal,
        refreshSession,
        signOut,
      }}
    >
      {children}
      {customer && (
        <SessionIdleGuard
          onLogout={async () => {
            await signOut();
            if (typeof window !== "undefined") {
              window.location.href = "/";
            }
          }}
        />
      )}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  return useContext(CustomerAuthContext);
}
