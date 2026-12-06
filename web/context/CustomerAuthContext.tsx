"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { CustomerAccountRecord, CustomerFamilyPreferences } from "@/lib/customer-auth/types";

export type AuthModalTab = "signin" | "signup" | "complete_mobile";

interface CustomerAuthContextValue {
  customer: CustomerAccountRecord | null;
  preferences: CustomerFamilyPreferences | null;
  isLoading: boolean;
  isAuthModalOpen: boolean;
  authModalTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue>({
  customer: null,
  preferences: null,
  isLoading: true,
  isAuthModalOpen: false,
  authModalTab: "signin",
  openAuthModal: () => {},
  closeAuthModal: () => {},
  refreshSession: async () => {},
  signOut: async () => {},
});

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<CustomerAccountRecord | null>(null);
  const [preferences, setPreferences] = useState<CustomerFamilyPreferences | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>("signin");

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/customer/auth/session", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.authenticated && data.customer) {
        setCustomer(data.customer);
        setPreferences(data.preferences ?? null);
        if (!data.customer.profileCompleted || !data.customer.mobileE164) {
          setAuthModalTab("complete_mobile");
          setIsAuthModalOpen(true);
        }
      } else {
        setCustomer(null);
        setPreferences(null);
      }
    } catch {
      // ignore network error on mount
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const openAuthModal = useCallback((tab: AuthModalTab = "signin") => {
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setIsAuthModalOpen(false);
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/customer/auth/session", { method: "DELETE" }).catch(() => {});
    setCustomer(null);
    setPreferences(null);
  }, []);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        preferences,
        isLoading,
        isAuthModalOpen,
        authModalTab,
        openAuthModal,
        closeAuthModal,
        refreshSession,
        signOut,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  return useContext(CustomerAuthContext);
}
