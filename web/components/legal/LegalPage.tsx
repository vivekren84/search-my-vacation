import { readFile } from "node:fs/promises";
import path from "node:path";

import PhoneLinks from "@/components/contact/PhoneLinks";
import WhatsAppLink from "@/components/contact/WhatsAppLink";
import PublicPage from "@/components/layout/PublicPage";
import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";

function LegalContact() {
  return (
  <div className="mt-5 min-w-0 rounded-2xl border border-[#e1ceb0] bg-white p-6 text-[#2A211C] dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
    <p className="font-semibold text-[#2A211C] dark:text-white">
      {siteBrand.name}
    </p>

    <div className="mt-5 flex min-w-0 flex-col items-start gap-3">
      <a
        className="max-w-full break-all underline underline-offset-4 [overflow-wrap:anywhere]"
        href={siteContact.emailHref}
      >
        {siteContact.email}
      </a>

      <PhoneLinks
        className="flex flex-wrap items-center gap-x-2.5 gap-y-1"
        linkClassName="inline-flex min-h-11 items-center underline underline-offset-4"
      />

      <WhatsAppLink compact />
    </div>

    <p className="mt-5 leading-7">
      Service hours: {siteContact.officeHours}
    </p>

    <p className="leading-7">
      Typical response time: Within four business hours
    </p>
  </div>
  );
}

function renderBlock(block: string, index: number) {
  if (block.trim() === "{{SMV_PUBLIC_CONTACT}}") {
    return <LegalContact key={index} />;
  }

  if (block.startsWith("# ")) return null;

  if (block.startsWith("## ")) {
    return (
      <h2 key={index} className="mt-10 text-2xl font-semibold">
        {block.replace(/^## \d*\.?\s?/, "")}
      </h2>
    );
  }

  if (block.startsWith("|")) {
    const rows = block
      .split("\n")
      .filter((line) => !/^\|[-\s|]+\|$/.test(line))
      .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));

    return (
      <div key={index} className="mt-5 overflow-x-auto rounded-xl border border-[#e1ceb0] bg-white dark:border-white/10 dark:bg-[#161412]">
        <table className="w-full table-fixed text-left text-sm">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className={rowIndex === 0 ? "bg-[#FFFDFC] font-semibold dark:bg-white/5 dark:text-white" : "border-t border-[#eadfce] dark:border-white/10"}>
                {row.map((cell, cellIndex) =>
                  rowIndex === 0 ? (
                    <th key={cellIndex} className="break-words px-4 py-3">{cell}</th>
                  ) : (
                    <td key={cellIndex} className="break-words px-4 py-3 text-[#2A211C] dark:text-white/85">{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (block.startsWith("- ")) {
    return (
      <ul key={index} className="mt-5 list-disc space-y-2 pl-6 leading-7 text-[#2A211C] dark:text-white/85">
        {block.split("\n").map((line) => <li key={line}>{line.slice(2)}</li>)}
      </ul>
    );
  }

  const emailRegex =
  /\[([^\]]+)\]\((mailto:[^)]+)\)/;

if (emailRegex.test(block)) {
  const match = block.match(emailRegex)!;

  return (
    <p key={index} className="mt-5 leading-8 text-[#2A211C] dark:text-white/85">
      {block.split(match[0])[0]}
      <a
        href={match[2]}
        className="max-w-full break-all underline underline-offset-4 [overflow-wrap:anywhere]"
      >
        {match[1]}
      </a>
      {block.split(match[0])[1]}
    </p>
  );
  }

  return (
    <p key={index} className="mt-5 leading-8 text-[#2A211C] dark:text-white/85">
      {block.replace(/\*\*/g, "")}
    </p>
  );
}

export default async function LegalPage({ file, title }: { file: string; title: string }) {
  const source = await readFile(path.join(process.cwd(), "..", "docs", "14-Legal", file), "utf8");
  const blocks = source
    .split("\n\n")
    .filter(
      (block) =>
        !block.includes("Table of Contents") &&
        !/^\d+\. \[/.test(block) &&
        !block.startsWith("| Document field | Value |"),
    );

  const effectiveMatch = source.match(/\|\s*\*\*Effective date\*\*\s*\|\s*([^|\n]+)\|/i);
  const updatedMatch = source.match(/\|\s*\*\*Last updated\*\*\s*\|\s*([^|\n]+)\|/i);
  const effectiveDate = effectiveMatch?.[1]?.trim() || "13 November 2026";
  const lastUpdated = updatedMatch?.[1]?.trim() || "25 December 2026";

  return (
    <PublicPage
      eyebrow="Legal"
      title={title}
      intro="Please read this information carefully. For questions about these terms or your information, contact Search My Vacation."
    >
      <article className="layout-container layout-container--reading layout-section min-w-0 text-[1.025rem]">
        <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-[#e1ceb0] bg-[#FAF7F1] px-4 py-3 text-xs font-semibold text-[#2A211C] dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
          <span>Effective Date: <strong>{effectiveDate}</strong></span>
          <span>Last Updated: <strong>{lastUpdated}</strong></span>
        </div>
        {blocks.map(renderBlock)}
      </article>
    </PublicPage>
  );
}
