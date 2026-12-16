"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

import SiteBrand from "@/components/brand/SiteBrand";
import { siteConfig } from "@/config/site.config";
import Container from "./Container";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { HeaderSoundToggle } from "@/components/media/AmbientAudioPlayer";
import { useCustomerAuth } from "@/context/CustomerAuthContext";

export default function Header() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [staffSession, setStaffSession] = useState<{ fullName: string; role: string; email: string } | null>(null);
  const { customer, pendingMobileVerification, signOut, openRaahiModal } = useCustomerAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    try {
      const raw = localStorage.getItem("smv_staff_session");
      if (raw) {
        setStaffSession(JSON.parse(raw));
      }
    } catch {}
  }, []);

  function handleStaffSignOut() {
    try {
      localStorage.removeItem("smv_staff_session");
      setStaffSession(null);
      router.push("/login");
    } catch {}
  }

  return (
    <header
      className="sticky inset-x-0 top-0 z-50 border-b border-white/10 bg-[#0E0D0C]/95 dark:bg-[#09090B]/95 shadow-[0_4px_18px_rgba(0,0,0,.2)] backdrop-blur-md transition-colors duration-200"
    >
      <Container variant="wide" className="flex h-16 items-center justify-between gap-2 px-4 md:h-auto md:min-h-[5.5rem] md:gap-4 md:py-3 xl:min-h-32 xl:py-2">
        <Link href="/" className="inline-block shrink-0">
          <SiteBrand
            variant="header"
            surface="dark"
            linked={false}
            preload
            className="w-[clamp(10rem,44vw,11.5rem)] min-h-[34px] max-w-[185px] shrink-0 text-white md:w-[clamp(9.5rem,22vw,11rem)] md:max-w-none xl:w-40 2xl:w-48"
          />
        </Link>

        <nav aria-label="Primary navigation" className="hidden min-w-0 flex-1 justify-center xl:flex">
          <ul className="flex items-center gap-2.5 xl:gap-3 2xl:gap-5">
            {siteConfig.navigation.map((item) => (
              <li key={`${item.label}-${item.href}`}>
                {item.href === "/plan" ? (
                  <button
                    type="button"
                    onClick={() => openRaahiModal()}
                    className="whitespace-nowrap text-xs xl:text-[13px] 2xl:text-sm font-medium tracking-wide text-white transition-colors duration-300 hover:text-[#F5951C]"
                  >
                    {item.label}
                  </button>
                ) : (
                  <Link
                    href={item.href}
                    aria-current={pathname === item.href ? "page" : undefined}
                    className="whitespace-nowrap text-xs xl:text-[13px] 2xl:text-sm font-medium tracking-wide text-white transition-colors duration-300 hover:text-white/75"
                  >
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5 xl:ml-0 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            {staffSession ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/portal/dashboard"
                  className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-[#F5951C]/60 bg-[#F5951C]/10 px-2.5 sm:px-3.5 py-1 sm:py-1.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-[#F5951C]/20 transition shadow whitespace-nowrap"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                  <span className="font-bold text-[#F5951C]">
                    {staffSession.fullName.split(" ")[0]}
                    <span className="hidden 2xl:inline">
                      {" "}({staffSession.role === "super_admin" ? "Super Admin" : staffSession.role.replace("_", " ")})
                    </span>
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-white/70 hidden 2xl:inline">
                    • Advisor Dashboard ➔
                  </span>
                </Link>
                <button
                  onClick={handleStaffSignOut}
                  className="text-[11px] text-white/50 hover:text-[#F5951C] px-2 py-1 rounded transition"
                  title="Sign Out of Advisor Workspace"
                >
                  Sign Out
                </button>
              </div>
            ) : customer ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/my-journeys"
                  className="flex items-center gap-2 rounded-full border border-[#F5951C]/60 bg-[#F5951C]/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#F5951C]/25 transition whitespace-nowrap"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                  <span className="font-bold text-[#F5951C]">
                    {customer.fullName.split(" ")[0]}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-white/80">
                    • My Journeys
                  </span>
                </Link>
                <Link
                  href="/my-journeys/profile"
                  className="text-[11px] text-white/80 hover:text-[#F5951C] px-1.5 py-1 rounded transition whitespace-nowrap"
                >
                  My Profile
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    router.push("/login");
                  }}
                  className="text-[11px] text-white/60 hover:text-[#F5951C] px-2 py-1 rounded transition"
                >
                  Sign Out
                </button>
              </div>
            ) : pendingMobileVerification ? (
              <Link
                href="/login?tab=complete_mobile"
                className="shrink-0 whitespace-nowrap rounded-full border border-[#F5951C]/70 bg-[#F5951C]/15 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#F5951C] transition hover:bg-[#F5951C]/25 inline-flex"
              >
                Complete Verification
              </Link>
            ) : (
              <Link
                href="/login"
                className="shrink-0 whitespace-nowrap rounded-full border border-white/30 px-3.5 xl:px-4 py-2 text-xs font-semibold uppercase tracking-[0.08em] text-white transition hover:border-[#F5951C] hover:text-[#F5951C] inline-flex"
              >
                Sign In
              </Link>
            )}
          </div>

          <div className="flex items-center gap-1.5 md:gap-2">
            <HeaderSoundToggle />
            <div className="hidden md:flex items-center">
              <ThemeToggle variant="compact" />
            </div>
          </div>

          <Link
            href="/journey-passport"
            className="hidden shrink-0 whitespace-nowrap rounded-full bg-[#F5951C] px-3.5 xl:px-4 py-2 text-[11px] xl:text-xs font-bold uppercase tracking-[0.06em] xl:tracking-[0.08em] text-[#0E0D0C] transition hover:bg-[#F5951C]/90 lg:inline-flex"
          >
            Plan My Experience
          </Link>

          <div className="relative xl:hidden">
            <button
              type="button"
              aria-expanded={isMenuOpen}
              aria-controls="mobile-primary-navigation"
              aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              onClick={() => setIsMenuOpen((isOpen) => !isOpen)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-white/30 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white md:h-auto md:w-auto md:border-white/70 md:px-4 md:py-2"
            >
              <span className="hidden md:inline">Menu</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                className="h-5 w-5 md:hidden"
              >
                {isMenuOpen ? (
                  <>
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </>
                ) : (
                  <>
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                  </>
                )}
              </svg>
              <span aria-hidden="true" className="hidden h-3 w-4 border-y border-current md:inline-block" />
            </button>

            {isMenuOpen ? (
              <nav
                id="mobile-primary-navigation"
                aria-label="Mobile primary navigation"
                className="absolute right-0 top-[calc(100%+0.75rem)] w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#0E0D0C]/98 dark:bg-[#09090B]/98 p-2 shadow-xl shadow-black/25 backdrop-blur-md"
              >
                <ul>
                  {staffSession && (
                    <li className="p-2.5 mb-2 rounded-xl bg-white/5 border border-white/10 text-xs">
                      <p className="text-[10px] uppercase tracking-wider text-[#F5951C] font-semibold">Active Advisor Session</p>
                      <p className="font-bold text-white mt-0.5">{staffSession.fullName}</p>
                      <Link
                        href="/portal/dashboard"
                        onClick={() => setIsMenuOpen(false)}
                        className="mt-2 block text-center rounded-lg bg-[#F5951C] py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0E0D0C]"
                      >
                        Open Advisor Portal
                      </Link>
                    </li>
                  )}
                  {siteConfig.navigation.map((item) => (
                    <li key={`${item.label}-${item.href}`}>
                      {item.href === "/plan" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setIsMenuOpen(false);
                            openRaahiModal();
                          }}
                          className="w-full text-left block rounded-xl px-4 py-3 text-sm font-medium text-white transition hover:bg-white/10"
                        >
                          {item.label}
                        </button>
                      ) : (
                        <Link
                          href={item.href}
                          onClick={() => setIsMenuOpen(false)}
                          aria-current={pathname === item.href ? "page" : undefined}
                          className="block rounded-xl px-4 py-3 text-sm font-medium text-white transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
                        >
                          {item.label}
                        </Link>
                      )}
                    </li>
                  ))}
                  {!staffSession && !customer && (
                    <li className="mt-2 border-t border-white/10 pt-2 flex flex-col gap-2 md:hidden">
                      <Link
                        href="/login"
                        onClick={() => setIsMenuOpen(false)}
                        className="block rounded-xl border border-white/30 px-4 py-2.5 text-center text-xs font-semibold uppercase tracking-[0.1em] text-white hover:border-[#F5951C] hover:text-[#F5951C]"
                      >
                        Sign In
                      </Link>
                    </li>
                  )}
                  {customer && !staffSession && (
                    <li className="mt-2 border-t border-white/10 pt-2 flex flex-col gap-2 md:hidden">
                      <Link
                        href="/my-journeys"
                        onClick={() => setIsMenuOpen(false)}
                        className="block rounded-xl bg-[#F5951C] px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.1em] text-[#0E0D0C]"
                      >
                        My Journeys ({customer.fullName.split(" ")[0]})
                      </Link>
                      <button
                        type="button"
                        onClick={async () => {
                          setIsMenuOpen(false);
                          await signOut();
                          router.push("/login");
                        }}
                        className="w-full text-left rounded-xl px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white/60 hover:text-[#F5951C]"
                      >
                        Sign Out
                      </button>
                    </li>
                  )}
                  {staffSession && (
                    <li className="pt-2 border-t border-white/10 mt-2">
                      <button
                        onClick={handleStaffSignOut}
                        className="w-full text-left rounded-xl px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white/50 hover:text-[#F5951C] transition"
                      >
                        Sign Out
                      </button>
                    </li>
                  )}
                  <li className="lg:hidden mt-2">
                    <Link
                      href="/journey-passport"
                      onClick={() => setIsMenuOpen(false)}
                      className="mt-1 block rounded-xl bg-[#F5951C] px-4 py-3 text-center text-xs font-bold uppercase tracking-[0.1em] text-[#0E0D0C]"
                    >
                      Plan My Experience
                    </Link>
                  </li>
                  <li className="mt-2 border-t border-white/10 pt-2.5 px-2 flex items-center justify-between md:hidden">
                    <span className="text-xs font-semibold uppercase tracking-wider text-white/70">Theme</span>
                    <ThemeToggle variant="compact" />
                  </li>
                </ul>
              </nav>
            ) : null}
          </div>
        </div>
      </Container>
    </header>
  );
}
