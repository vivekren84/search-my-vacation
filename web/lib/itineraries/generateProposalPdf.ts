import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

export interface ParsedDayScheduleItem {
  time: string;
  activity: string;
  details: string;
}

export interface ParsedProposalDay {
  dayNumber: number;
  title: string;
  subtitle: string;
  route: string;
  base: string;
  highlights: string;
  hotel: string;
  meals: string;
  overnight: string;
  tip: string;
  schedule: ParsedDayScheduleItem[];
  bullets: string[];
}

export interface ParsedProposalData {
  title: string;
  subtitle: string;
  duration: string;
  travelWindow: string;
  route: string;
  staySummary: string;
  overview: string;
  clientName: string;
  tripCode: string;
  clientMobile: string;
  days: ParsedProposalDay[];
  hotels: Array<{ location: string; nights: string; hotelName: string; roomCategory: string; meals: string }>;
  inclusions: string[];
  exclusions: string[];
  terms: string[];
  costSummary: string[];
}

export interface GenerateProposalPdfInput {
  rawText: string;
  tripCode?: string;
  clientName?: string;
  clientMobile?: string;
  clientType?: string;
  destination?: string;
  duration?: string;
  sourceCity?: string;
  planningDetails?: string;
}

const NAVY = "#12395B";
const GOLD = "#F5951C";
const SLATE = "#475569";
const INK = "#1E293B";
const LIGHT_BG = "#F3F7FA";
const TIP_BG = "#EEF5F8";
const TIP_BORDER = "#2B7A9B";
const TEAL = "#138A83";

function cleanMarkdownLine(line: string): string {
  return line
    .replace(/^#+\s*/, "")
    .replace(/\*\*/g, "")
    .replace(/`/g, "")
    .trim();
}

function stripUnsupportedUnicode(text: string): string {
  // Helvetica built-in PDF font handles Latin-1; replace arrows/emojis cleanly so zero garbled glyphs appear
  return text
    .replace(/[→➔]/g, "->")
    .replace(/›/g, ">")
    .replace(/•/g, "-")
    .replace(/·/g, " | ")
    .replace(/₹/g, "INR ")
    .replace(/★/g, "*")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseClaudeItineraryText(input: GenerateProposalPdfInput): ParsedProposalData {
  const raw = (input.rawText || "").trim();

  // Attempt JSON parse first if Claude returned structured JSON
  if (raw.startsWith("{")) {
    try {
      const json = JSON.parse(raw);
      const days: ParsedProposalDay[] = Array.isArray(json.days)
        ? json.days.map((d: any, idx: number) => ({
            dayNumber: Number(d.dayNumber || idx + 1),
            title: String(d.title || `Day ${idx + 1}`),
            subtitle: String(d.subtitle || ""),
            route: String(d.route || ""),
            base: String(d.base || d.destination || ""),
            highlights: String(d.highlights || d.summary || ""),
            hotel: String(d.hotel || ""),
            meals: String(d.meals || ""),
            overnight: String(d.overnight || d.base || ""),
            tip: String(d.tip || d.note || ""),
            schedule: Array.isArray(d.schedule) ? d.schedule : [],
            bullets: Array.isArray(d.bullets) ? d.bullets : [],
          }))
        : [];

      return {
        title: String(json.title || input.destination || "Curated Journey"),
        subtitle: String(json.subtitle || input.clientType || "Bespoke Travel Proposal"),
        duration: String(json.duration || input.duration || `${days.length || 5} Days`),
        travelWindow: String(json.travelWindow || input.duration || ""),
        route: String(json.route || input.destination || ""),
        staySummary: String(json.staySummary || ""),
        overview: String(json.overview || input.planningDetails || "A thoughtfully paced bespoke journey curated by Search My Vacation."),
        clientName: String(json.clientName || input.clientName || "Valued Guest"),
        tripCode: String(json.tripCode || input.tripCode || ""),
        clientMobile: String(json.clientMobile || input.clientMobile || ""),
        days,
        hotels: Array.isArray(json.hotels) ? json.hotels : [],
        inclusions: Array.isArray(json.inclusions) ? json.inclusions : [],
        exclusions: Array.isArray(json.exclusions) ? json.exclusions : [],
        terms: Array.isArray(json.terms) ? json.terms : [],
        costSummary: Array.isArray(json.costSummary) ? json.costSummary : [],
      };
    } catch {
      // Fall through to markdown/text parser
    }
  }

  const lines = raw.split(/\r?\n/);
  const days: ParsedProposalDay[] = [];
  const inclusions: string[] = [];
  const exclusions: string[] = [];
  const terms: string[] = [];
  const costSummary: string[] = [];
  const hotels: Array<{ location: string; nights: string; hotelName: string; roomCategory: string; meals: string }> = [];

  let currentDay: ParsedProposalDay | null = null;
  let section: "intro" | "day" | "inclusions" | "exclusions" | "terms" | "hotels" | "cost" = "intro";
  const overviewLines: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const lower = cleanMarkdownLine(trimmed).toLowerCase();

    // Detect Day headings like "Day 1: ...", "DAY 01 - ...", "### Day 2 ..."
    const dayMatch = cleanMarkdownLine(trimmed).match(/^day\s*0*(\d+)\s*[:\-–—.]?\s*(.*)$/i);
    if (dayMatch) {
      if (currentDay) days.push(currentDay);
      const dayNum = Number(dayMatch[1]);
      const titleText = dayMatch[2]?.trim() || `Day ${dayNum}`;
      currentDay = {
        dayNumber: dayNum,
        title: titleText,
        subtitle: titleText,
        route: "",
        base: titleText.split(/[-–—,|]/)[0]?.trim() || "",
        highlights: titleText,
        hotel: "",
        meals: "",
        overnight: "",
        tip: "",
        schedule: [],
        bullets: [],
      };
      section = "day";
      continue;
    }

    if (lower.includes("inclusion") && lower.length < 40) {
      if (currentDay) {
        days.push(currentDay);
        currentDay = null;
      }
      section = "inclusions";
      continue;
    }
    if (lower.includes("exclusion") && lower.length < 40) {
      if (currentDay) {
        days.push(currentDay);
        currentDay = null;
      }
      section = "exclusions";
      continue;
    }
    if ((lower.includes("terms") || lower.includes("cancellation")) && lower.length < 50) {
      if (currentDay) {
        days.push(currentDay);
        currentDay = null;
      }
      section = "terms";
      continue;
    }
    if ((lower.includes("hotel") && lower.includes("stay")) || lower === "hotels" || lower === "suggested hotels") {
      if (currentDay) {
        days.push(currentDay);
        currentDay = null;
      }
      section = "hotels";
      continue;
    }
    if ((lower.includes("package cost") || lower.includes("pricing") || lower.includes("commercial")) && lower.length < 50) {
      if (currentDay) {
        days.push(currentDay);
        currentDay = null;
      }
      section = "cost";
      continue;
    }

    const cleaned = cleanMarkdownLine(trimmed);

    if (section === "day" && currentDay) {
      // Check markdown table rows: | Time | Activity | Details |
      if (trimmed.startsWith("|") && !trimmed.includes("---")) {
        const cells = trimmed
          .split("|")
          .map((c) => cleanMarkdownLine(c))
          .filter(Boolean);
        if (cells.length >= 2 && cells[0].toLowerCase() !== "time") {
          currentDay.schedule.push({
            time: cells[0] || "",
            activity: cells[1] || "",
            details: cells.slice(2).join(" ") || cells[1] || "",
          });
          continue;
        }
      }

      if (/^meals?\s*:/i.test(cleaned)) {
        currentDay.meals = cleaned.replace(/^meals?\s*:\s*/i, "");
        continue;
      }
      if (/^(hotel|stay|accommodation)\s*:/i.test(cleaned)) {
        currentDay.hotel = cleaned.replace(/^(hotel|stay|accommodation)\s*:\s*/i, "");
        continue;
      }
      if (/^overnight\s*:/i.test(cleaned)) {
        currentDay.overnight = cleaned.replace(/^overnight\s*:\s*/i, "");
        continue;
      }
      if (/^(tip|note|good to know|why this order|timing note|tiger's travel tip)\s*:/i.test(cleaned)) {
        currentDay.tip = cleaned;
        continue;
      }
      if (cleaned.includes(">") && currentDay.route === "" && cleaned.length < 120) {
        currentDay.route = cleaned;
        continue;
      }

      // Parse time-prefixed bullets: "- 8:00 AM - Activity: Details" or "- Morning: ..."
      const bulletText = cleaned.replace(/^[-*•]\s*/, "");
      const timeMatch = bulletText.match(/^(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?(?:\s*[-–]\s*\d{1,2}[:.]\d{2}\s*(?:AM|PM)?)?|Early morning|Morning|Afternoon|Evening|Sunset|Night)\s*[-–:]\s*(.+)$/i);
      if (timeMatch) {
        currentDay.schedule.push({
          time: timeMatch[1].trim(),
          activity: timeMatch[2].split(/[–—:]/)[0]?.trim() || "Activity",
          details: timeMatch[2].trim(),
        });
      } else {
        currentDay.bullets.push(bulletText);
      }
    } else if (section === "inclusions") {
      inclusions.push(cleaned.replace(/^[-*•✓✔]\s*/, ""));
    } else if (section === "exclusions") {
      exclusions.push(cleaned.replace(/^[-*•✗×]\s*/, ""));
    } else if (section === "terms") {
      terms.push(cleaned.replace(/^[-*•]\s*/, ""));
    } else if (section === "cost") {
      costSummary.push(cleaned.replace(/^[-*•]\s*/, ""));
    } else if (section === "hotels") {
      if (trimmed.startsWith("|") && !trimmed.includes("---")) {
        const cells = trimmed.split("|").map((c) => cleanMarkdownLine(c)).filter(Boolean);
        if (cells.length >= 2 && cells[0].toLowerCase() !== "location" && cells[0].toLowerCase() !== "city") {
          hotels.push({
            location: cells[0] || "",
            nights: cells[1] || "",
            hotelName: cells[2] || cells[1] || "",
            roomCategory: cells[3] || "3* Deluxe / 4*",
            meals: cells[4] || "Breakfast & Dinner",
          });
        }
      } else {
        hotels.push({
          location: cleaned.replace(/^[-*•]\s*/, ""),
          nights: "",
          hotelName: "",
          roomCategory: "3* Deluxe / 4*",
          meals: "As per itinerary",
        });
      }
    } else if (section === "intro" && overviewLines.length < 4 && cleaned.length > 20) {
      overviewLines.push(cleaned);
    }
  }

  if (currentDay) days.push(currentDay);

  if (days.length === 0) {
    days.push({
      dayNumber: 1,
      title: input.destination || "Curated Itinerary",
      subtitle: input.duration || "Day-by-Day Schedule",
      route: input.destination || "",
      base: input.destination || "",
      highlights: raw.slice(0, 140),
      hotel: "",
      meals: "As listed",
      overnight: input.destination || "",
      tip: "",
      schedule: [],
      bullets: lines.map((l) => cleanMarkdownLine(l)).filter(Boolean).slice(0, 12),
    });
  }

  return {
    title: (input.destination || days[0]?.base || "Bespoke Journey").toUpperCase(),
    subtitle: input.clientType || "Curated Slow-Travel Experience",
    duration: input.duration || `${Math.max(1, days.length - 1)} Nights / ${days.length} Days`,
    travelWindow: input.duration || `${days.length} Days`,
    route: input.destination || days.map((d) => d.base).filter(Boolean).join(" -> "),
    staySummary: hotels.length > 0 ? hotels.map((h) => h.location).join(", ") : input.destination || "Curated 3* Deluxe / 4* Stays",
    overview:
      overviewLines.join(" ") ||
      input.planningDetails ||
      "A thoughtfully paced bespoke journey curated with vetted 3* Deluxe / 4* stays and private cab transfers throughout.",
    clientName: input.clientName || "Valued Guest",
    tripCode: input.tripCode || "",
    clientMobile: input.clientMobile || "",
    days,
    hotels,
    inclusions,
    exclusions,
    terms:
      terms.length > 0
        ? terms
        : [
            "Rates and hotel confirmations are subject to availability at the time of booking.",
            "Standard check-in is 14:00 hrs and check-out is 11:00 hrs unless stated otherwise.",
            "Sightseeing sequence may be adjusted to suit local conditions, traffic, and weather.",
            "This itinerary is confidential and prepared exclusively for the named guest.",
          ],
    costSummary,
  };
}

async function fetchUnsplashBuffer(query: string, accessKey: string): Promise<Buffer | null> {
  if (!accessKey || !query.trim()) return null;
  try {
    const searchUrl = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=1&content_filter=high`;
    const res = await fetch(searchUrl, {
      headers: { Authorization: `Client-ID ${accessKey}` },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const imgUrl: string | undefined = data?.results?.[0]?.urls?.regular || data?.results?.[0]?.urls?.small;
    if (!imgUrl) return null;
    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(4500) });
    if (!imgRes.ok) return null;
    const arr = await imgRes.arrayBuffer();
    return Buffer.from(arr);
  } catch {
    return null;
  }
}

function loadLocalPublicImage(relPath: string): Buffer | null {
  try {
    const abs = path.join(process.cwd(), "public", relPath.replace(/^\/+/, ""));
    if (fs.existsSync(abs)) {
      return fs.readFileSync(abs);
    }
  } catch {
    // ignore missing asset
  }
  return null;
}

export async function generateBrandedProposalPdf(
  input: GenerateProposalPdfInput
): Promise<{ buffer: Buffer; fileName: string; unsplashCount: number; parsed: ParsedProposalData }> {
  const parsed = parseClaudeItineraryText(input);
  const accessKey = process.env.UNSPLASH_ACCESS_KEY || "";

  // Fetch cover + day photos from Unsplash in parallel (with local fallback)
  const fallbackHero = loadLocalPublicImage("images/golden-hour.png");
  const darkLogo = loadLocalPublicImage("brand/official/web/web-header-dark-bg-transparent-rule-orange.png");
  const lightLogo = loadLocalPublicImage("brand/official/web/web-header-light-bg-transparent-rule-orange.png");
  const watermarkImg = loadLocalPublicImage("brand/official/logo_wbg.png");

  const dayQueries = parsed.days.slice(0, 12).map((d) => `${parsed.title} ${d.title} travel landscape`);
  const [coverPhotoRaw, ...dayPhotosRaw] = await Promise.all([
    fetchUnsplashBuffer(`${input.destination || parsed.title} scenic travel landscape`, accessKey),
    ...dayQueries.map((q) => fetchUnsplashBuffer(q, accessKey)),
  ]);

  let unsplashCount = 0;
  if (coverPhotoRaw) unsplashCount++;
  for (const buf of dayPhotosRaw) {
    if (buf) unsplashCount++;
  }

  const coverPhoto = coverPhotoRaw || fallbackHero;

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 44, bottom: 16, left: 44, right: 44 },
    bufferPages: true,
    info: {
      Title: `${parsed.title} - ${parsed.clientName}`,
      Author: "Search My Vacation",
      Subject: "Bespoke Travel Proposal",
    },
  });

  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));

  const pageWidth = doc.page.width; // 595.28
  const pageHeight = doc.page.height; // 841.89
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let pageNumber = 0;

  function drawWatermark(centerYOverride?: number) {
    if (!watermarkImg) return;
    doc.save();
    // Match Andaman reference soft rainbow arch watermark
    doc.opacity(0.11);
    const wmWidth = 310;
    const wmHeight = wmWidth * 0.88;
    const wmY = centerYOverride ?? (pageHeight - wmHeight) / 2;
    doc.image(watermarkImg, (pageWidth - wmWidth) / 2, wmY, {
      width: wmWidth,
    });
    doc.restore();
  }

  function drawTranslucentBox(
    x: number,
    y: number,
    w: number,
    h: number,
    fillColor: string,
    alpha = 0.45,
    strokeColor?: string,
    radius = 0
  ) {
    doc.save();
    doc.opacity(alpha);
    if (radius > 0) {
      doc.roundedRect(x, y, w, h, radius).fill(fillColor);
    } else {
      doc.rect(x, y, w, h).fill(fillColor);
    }
    doc.restore();
    if (strokeColor) {
      doc.save();
      doc.strokeColor(strokeColor).lineWidth(0.75);
      if (radius > 0) {
        doc.roundedRect(x, y, w, h, radius).stroke();
      } else {
        doc.rect(x, y, w, h).stroke();
      }
      doc.restore();
    }
  }

  function drawFooter() {
    const footerY = pageHeight - 34;
    doc.save();
    doc.strokeColor("#CBD5E1").lineWidth(0.5).moveTo(margin, footerY - 8).lineTo(pageWidth - margin, footerY - 8).stroke();
    doc.fillColor("#64748B").font("Helvetica").fontSize(8);
    const leftText = stripUnsupportedUnicode(
      `${parsed.title} | ${parsed.duration} | Prepared for ${parsed.clientName}`
    );
    doc.text(leftText, margin, footerY, { width: contentWidth - 65, lineBreak: false });
    doc.text(`Page ${pageNumber}`, pageWidth - margin - 55, footerY, {
      width: 55,
      align: "right",
      lineBreak: false,
    });
    doc.restore();
  }

  function drawInnerHeader() {
    pageNumber++;
    drawWatermark();
    if (lightLogo) {
      doc.image(lightLogo, margin, 26, { width: 155 });
    } else {
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(12).text("SEARCH MY VACATION", margin, 32);
    }
    drawFooter();
  }

  function drawSectionTitle(title: string, y: number): number {
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(17).text(stripUnsupportedUnicode(title), margin, y);
    const nextY = doc.y + 4;
    doc.rect(margin, nextY, 42, 3).fill(GOLD);
    return nextY + 18;
  }

  // ==================== PAGE 1: COVER ====================
  pageNumber++;
  const heroHeight = 315;
  if (coverPhoto) {
    try {
      doc.save();
      doc.rect(0, 0, pageWidth, heroHeight).clip();
      doc.image(coverPhoto, 0, 0, { width: pageWidth, height: heroHeight, cover: [pageWidth, heroHeight] });
      doc.restore();
    } catch {
      doc.rect(0, 0, pageWidth, heroHeight).fill(NAVY);
    }
  } else {
    doc.rect(0, 0, pageWidth, heroHeight).fill(NAVY);
  }

  // Dark gradient scrim over hero
  doc.save();
  doc.opacity(0.48).rect(0, 0, pageWidth, heroHeight).fill("#0F172A");
  doc.restore();

  if (darkLogo) {
    doc.image(darkLogo, margin, 26, { width: 155 });
  }

  doc.fillColor("#F8FAFC").font("Helvetica-Bold").fontSize(9.5).text(
    stripUnsupportedUnicode(parsed.duration.toUpperCase()),
    margin,
    heroHeight - 115,
    { characterSpacing: 2 }
  );
  doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(26).text(
    stripUnsupportedUnicode(parsed.title),
    margin,
    heroHeight - 94,
    { width: contentWidth }
  );
  doc.fillColor("#E2E8F0").font("Helvetica").fontSize(11).text(
    stripUnsupportedUnicode(parsed.subtitle),
    margin,
    doc.y + 4,
    { width: contentWidth }
  );

  // Watermark on lower white half (centered below cover hero)
  drawWatermark(heroHeight + (pageHeight - heroHeight - 310 * 0.88) / 2 - 12);

  // 3-column summary card (translucent so watermark shows through naturally)
  const cardY = heroHeight + 28;
  const cardH = 82;
  drawTranslucentBox(margin, cardY, contentWidth, cardH, "#F4F7FA", 0.45, "#DCE4EC", 8);
  const colW = contentWidth / 3;
  const summaryCols = [
    { label: "TRAVEL WINDOW", val: parsed.travelWindow || parsed.duration },
    { label: "ROUTE", val: parsed.route || parsed.title },
    { label: "STAY", val: parsed.staySummary || "3* Deluxe / 4* Curated" },
  ];
  summaryCols.forEach((col, i) => {
    const x = margin + i * colW + 12;
    doc.fillColor("#64748B").font("Helvetica-Bold").fontSize(7.5).text(col.label, x, cardY + 14, { width: colW - 24 });
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9.5).text(stripUnsupportedUnicode(col.val), x, cardY + 28, {
      width: colW - 24,
    });
  });

  // Overview narrative
  doc.fillColor(SLATE).font("Helvetica").fontSize(10.5).text(
    stripUnsupportedUnicode(parsed.overview),
    margin,
    cardY + cardH + 26,
    { width: contentWidth, lineGap: 4 }
  );

  // Prepared exclusively for
  const prepY = Math.max(doc.y + 28, 560);
  doc.fillColor("#64748B").font("Helvetica-Bold").fontSize(8).text("PREPARED EXCLUSIVELY FOR", margin, prepY, {
    characterSpacing: 1,
  });
  const clientLine = [parsed.clientName, parsed.tripCode, parsed.clientMobile].filter(Boolean).join("  |  ");
  doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(13).text(stripUnsupportedUnicode(clientLine), margin, prepY + 15);
  drawFooter();

  // ==================== PAGE 2: TRIP AT A GLANCE ====================
  doc.addPage();
  drawInnerHeader();
  let y = drawSectionTitle("TRIP AT A GLANCE", 82);

  // Table Header
  const glanceCols = [65, 95, 195, 85, 67];
  const glanceHeaders = ["Day", "Base", "Experience", "Overnight", "Meals"];
  doc.rect(margin, y, contentWidth, 24).fill(NAVY);
  let cx = margin + 8;
  glanceHeaders.forEach((h, i) => {
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8.5).text(h, cx, y + 7, { width: glanceCols[i] - 10 });
    cx += glanceCols[i];
  });
  y += 24;

  parsed.days.forEach((d, idx) => {
    if (y > pageHeight - 90) {
      doc.addPage();
      drawInnerHeader();
      y = 85;
    }
    const rowH = 28;
    if (idx % 2 === 1) {
      drawTranslucentBox(margin, y, contentWidth, rowH, LIGHT_BG, 0.45);
    }
    doc.strokeColor("#E2E8F0").lineWidth(0.5).moveTo(margin, y + rowH).lineTo(pageWidth - margin, y + rowH).stroke();

    const vals = [
      `Day ${String(d.dayNumber).padStart(2, "0")}`,
      d.base || "-",
      d.highlights || d.title,
      d.overnight || d.base || "-",
      d.meals || "-",
    ];
    let rx = margin + 8;
    vals.forEach((v, i) => {
      doc.fillColor(i === 0 ? NAVY : INK).font(i === 0 ? "Helvetica-Bold" : "Helvetica").fontSize(8).text(
        stripUnsupportedUnicode(v),
        rx,
        y + 7,
        { width: glanceCols[i] - 10, height: rowH - 8, ellipsis: true }
      );
      rx += glanceCols[i];
    });
    y += rowH;
  });

  // ==================== DAY-BY-DAY PAGES ====================
  parsed.days.forEach((day, idx) => {
    doc.addPage();
    drawInnerHeader();
    let dy = 78;

    // Day Hero Photo
    const dayPhoto = dayPhotosRaw[idx] || coverPhoto;
    const dayHeroH = 165;
    if (dayPhoto) {
      try {
        doc.save();
        doc.roundedRect(margin, dy, contentWidth, dayHeroH, 8).clip();
        doc.image(dayPhoto, margin, dy, { width: contentWidth, height: dayHeroH, cover: [contentWidth, dayHeroH] });
        doc.opacity(0.45).rect(margin, dy + dayHeroH - 65, contentWidth, 65).fill("#0F172A");
        doc.restore();
      } catch {
        doc.roundedRect(margin, dy, contentWidth, dayHeroH, 8).fill(NAVY);
      }
    } else {
      doc.roundedRect(margin, dy, contentWidth, dayHeroH, 8).fill(NAVY);
    }

    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(15).text(
      `DAY ${String(day.dayNumber).padStart(2, "0")}`,
      margin + 16,
      dy + dayHeroH - 48
    );
    doc.fillColor("#F1F5F9").font("Helvetica").fontSize(10).text(
      stripUnsupportedUnicode(day.title),
      margin + 16,
      dy + dayHeroH - 26,
      { width: contentWidth - 32 }
    );
    dy += dayHeroH + 16;

    if (day.route) {
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(10).text(stripUnsupportedUnicode(day.route), margin, dy, {
        width: contentWidth,
      });
      dy = doc.y + 8;
    }

    // Schedule table or bullets
    if (day.schedule.length > 0) {
      const sCols = [90, 125, contentWidth - 215];
      doc.rect(margin, dy, contentWidth, 22).fill(NAVY);
      doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8.5);
      doc.text("Time", margin + 8, dy + 6, { width: sCols[0] - 12 });
      doc.text("Activity", margin + sCols[0] + 6, dy + 6, { width: sCols[1] - 12 });
      doc.text("Details", margin + sCols[0] + sCols[1] + 6, dy + 6, { width: sCols[2] - 12 });
      dy += 22;

      day.schedule.forEach((item, sIdx) => {
        if (dy > pageHeight - 110) {
          doc.addPage();
          drawInnerHeader();
          dy = 82;
        }
        const detailH = doc.font("Helvetica").fontSize(8.5).heightOfString(stripUnsupportedUnicode(item.details), {
          width: sCols[2] - 12,
        });
        const rowH = Math.max(24, detailH + 12);
        if (sIdx % 2 === 1) {
          drawTranslucentBox(margin, dy, contentWidth, rowH, LIGHT_BG, 0.45);
        }
        doc.strokeColor("#E2E8F0").lineWidth(0.5).moveTo(margin, dy + rowH).lineTo(pageWidth - margin, dy + rowH).stroke();

        doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(8).text(stripUnsupportedUnicode(item.time), margin + 8, dy + 6, {
          width: sCols[0] - 12,
        });
        doc.fillColor(INK).font("Helvetica-Bold").fontSize(8).text(stripUnsupportedUnicode(item.activity), margin + sCols[0] + 6, dy + 6, {
          width: sCols[1] - 12,
        });
        doc.fillColor(SLATE).font("Helvetica").fontSize(8.5).text(stripUnsupportedUnicode(item.details), margin + sCols[0] + sCols[1] + 6, dy + 6, {
          width: sCols[2] - 12,
        });
        dy += rowH;
      });
      dy += 12;
    } else if (day.bullets.length > 0) {
      day.bullets.forEach((b) => {
        if (dy > pageHeight - 90) {
          doc.addPage();
          drawInnerHeader();
          dy = 82;
        }
        doc.fillColor(INK).font("Helvetica").fontSize(9.5).text(
          `- ${stripUnsupportedUnicode(b)}`,
          margin + 8,
          dy,
          { width: contentWidth - 16, lineGap: 3 }
        );
        dy = doc.y + 5;
      });
      dy += 8;
    }

    // Meals / Hotel / Overnight meta
    const metaParts = [
      day.meals ? `Meals: ${day.meals}` : null,
      day.hotel ? `Hotel: ${day.hotel}` : null,
      day.overnight ? `Overnight: ${day.overnight}` : null,
    ].filter(Boolean);
    if (metaParts.length > 0) {
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(9).text(stripUnsupportedUnicode(metaParts.join("   |   ")), margin, dy, {
        width: contentWidth,
      });
      dy = doc.y + 12;
    }

    if (day.tip && dy < pageHeight - 100) {
      const tipText = stripUnsupportedUnicode(day.tip);
      const tipH = doc.font("Helvetica").fontSize(8.5).heightOfString(tipText, { width: contentWidth - 28 }) + 20;
      drawTranslucentBox(margin, dy, contentWidth, tipH, TIP_BG, 0.5);
      doc.rect(margin, dy, 3.5, tipH).fill(TIP_BORDER);
      doc.fillColor(NAVY).font("Helvetica").fontSize(8.5).text(tipText, margin + 14, dy + 10, {
        width: contentWidth - 28,
      });
    }
  });

  // ==================== HOTELS / INCLUSIONS / TERMS ====================
  if (parsed.hotels.length > 0 || parsed.costSummary.length > 0) {
    doc.addPage();
    drawInnerHeader();
    let hy = drawSectionTitle("HOTEL & STAY INFORMATION", 82);

    if (parsed.hotels.length > 0) {
      const hCols = [130, 65, 165, contentWidth - 360];
      doc.rect(margin, hy, contentWidth, 24).fill(NAVY);
      ["Location", "Nights", "Hotel Name", "Category / Meals"].forEach((h, i) => {
        const x = margin + hCols.slice(0, i).reduce((a, b) => a + b, 0) + 8;
        doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(8.5).text(h, x, hy + 7, { width: hCols[i] - 10 });
      });
      hy += 24;
      parsed.hotels.forEach((h, i) => {
        const vals = [h.location, h.nights || "-", h.hotelName || "3* Deluxe / 4* Curated", `${h.roomCategory} (${h.meals})`];
        let maxCellH = 18;
        vals.forEach((v, cIdx) => {
          const ch = doc.font("Helvetica").fontSize(8.5).heightOfString(stripUnsupportedUnicode(v), {
            width: hCols[cIdx] - 10,
          });
          if (ch > maxCellH) maxCellH = ch;
        });
        const rowH = Math.max(26, maxCellH + 12);
        if (hy + rowH > pageHeight - 70) {
          doc.addPage();
          drawInnerHeader();
          hy = 82;
        }
        if (i % 2 === 1) {
          drawTranslucentBox(margin, hy, contentWidth, rowH, LIGHT_BG, 0.45);
        }
        doc.strokeColor("#E2E8F0").lineWidth(0.5).moveTo(margin, hy + rowH).lineTo(pageWidth - margin, hy + rowH).stroke();
        vals.forEach((v, cIdx) => {
          const x = margin + hCols.slice(0, cIdx).reduce((a, b) => a + b, 0) + 8;
          doc.fillColor(INK).font("Helvetica").fontSize(8.5).text(stripUnsupportedUnicode(v), x, hy + 7, {
            width: hCols[cIdx] - 10,
          });
        });
        hy += rowH;
      });
      hy += 20;
    }

    if (parsed.costSummary.length > 0) {
      hy = drawSectionTitle("PACKAGE COST", hy);
      parsed.costSummary.forEach((line) => {
        doc.fillColor(INK).font("Helvetica").fontSize(9.5).text(`- ${stripUnsupportedUnicode(line)}`, margin, hy, {
          width: contentWidth,
        });
        hy = doc.y + 5;
      });
    }
  }

  if (parsed.inclusions.length > 0 || parsed.exclusions.length > 0) {
    doc.addPage();
    drawInnerHeader();
    let iy = drawSectionTitle("INCLUSIONS & EXCLUSIONS", 82);
    const halfW = (contentWidth - 16) / 2;

    doc.rect(margin, iy, halfW, 24).fill(TEAL);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(9.5).text("Inclusions", margin + 10, iy + 7);
    doc.rect(margin + halfW + 16, iy, halfW, 24).fill(TEAL);
    doc.fillColor("#FFFFFF").font("Helvetica-Bold").fontSize(9.5).text("Exclusions", margin + halfW + 26, iy + 7);

    let leftY = iy + 32;
    let rightY = iy + 32;
    parsed.inclusions.forEach((inc) => {
      doc.fillColor(INK).font("Helvetica").fontSize(8.8).text(`- ${stripUnsupportedUnicode(inc)}`, margin + 4, leftY, {
        width: halfW - 8,
      });
      leftY = doc.y + 5;
    });
    parsed.exclusions.forEach((exc) => {
      doc.fillColor(INK).font("Helvetica").fontSize(8.8).text(`- ${stripUnsupportedUnicode(exc)}`, margin + halfW + 20, rightY, {
        width: halfW - 8,
      });
      rightY = doc.y + 5;
    });
  }

  // Final Terms & Conditions Page
  doc.addPage();
  drawInnerHeader();
  let ty = drawSectionTitle("TERMS, CONDITIONS & CANCELLATION", 82);
  parsed.terms.forEach((t) => {
    doc.fillColor(SLATE).font("Helvetica").fontSize(9.5).text(`- ${stripUnsupportedUnicode(t)}`, margin, ty, {
      width: contentWidth,
      lineGap: 3,
    });
    ty = doc.y + 8;
  });

  doc.fillColor(NAVY).font("Helvetica-BoldOblique").fontSize(12).text(
    "More than a Trip. It's an Experience.",
    margin,
    pageHeight - 95,
    { width: contentWidth, align: "center", lineBreak: false }
  );
  doc.rect((pageWidth - 52) / 2, pageHeight - 75, 52, 2.5).fill(GOLD);

  doc.end();

  const buffer = await new Promise<Buffer>((resolve) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });

  const safeCode = (parsed.tripCode || "SMV").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeClient = (parsed.clientName || "Proposal").replace(/[^a-zA-Z0-9_-]+/g, "_");
  const fileName = `${safeCode}_${safeClient}_Itinerary.pdf`;

  return { buffer, fileName, unsplashCount, parsed };
}
