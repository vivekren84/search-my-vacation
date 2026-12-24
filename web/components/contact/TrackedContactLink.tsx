"use client";

import type { ReactNode } from "react";
import { trackGa4ContactClick } from "@/lib/analytics/ga4";

interface TrackedContactLinkProps {
  channel: "phone" | "email";
  href: string;
  className?: string;
  children: ReactNode;
}

export default function TrackedContactLink({
  channel,
  href,
  className,
  children,
}: TrackedContactLinkProps) {
  return (
    <a
      href={href}
      className={className}
      onClick={() => trackGa4ContactClick(channel, href)}
    >
      {children}
    </a>
  );
}
