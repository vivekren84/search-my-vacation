import TrackedContactLink from "@/components/contact/TrackedContactLink";
import { siteContact } from "@/config/contact.config";

interface PhoneLinksProps {
  className?: string;
  linkClassName?: string;
  prefix?: string;
}

export default function PhoneLinks({
  className = "flex flex-wrap items-center gap-x-2.5 gap-y-1",
  linkClassName = "inline-flex min-h-11 items-center underline decoration-[#F5951C] underline-offset-4 hover:text-white",
  prefix,
}: PhoneLinksProps) {
  return (
    <div className={className}>
      {prefix ? <span className="shrink-0">{prefix}</span> : null}
      {siteContact.phoneEntries.map((entry, idx) => (
        <span key={entry.href} className="inline-flex items-center">
          <TrackedContactLink
            channel="phone"
            href={entry.href}
            aria-label={`Call Search My Vacation on ${entry.fullDisplay}`}
            className={linkClassName}
          >
            {entry.shortDisplay}
          </TrackedContactLink>
          {idx < siteContact.phoneEntries.length - 1 ? (
            <span aria-hidden="true" className="ml-2.5 opacity-50">
              /
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}
