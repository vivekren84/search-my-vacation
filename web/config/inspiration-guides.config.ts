export interface InspirationGuideSection {
  heading: string;
  body: string;
}

export interface InspirationGuide {
  slug: string;
  title: string;
  eyebrow: string;
  metaTitle: string;
  metaDescription: string;
  publishedIso: string;
  readTime: string;
  heroImage: string;
  heroAlt: string;
  intro: string;
  sections: readonly InspirationGuideSection[];
  relatedDestinations: readonly { slug: string; label: string }[];
  extraLinks?: readonly { href: string; label: string }[];
}

export const INSPIRATION_GUIDES: readonly InspirationGuide[] = [
  {
    slug: "weekend-getaways-from-chennai",
    title: "Weekend Getaways from Chennai",
    eyebrow: "Short Escapes · South India",
    metaTitle: "Weekend Getaways from Chennai (2–4 Day Escapes) | Search My Vacation",
    metaDescription:
      "Plan a refreshing 2N/3D or long-weekend getaway from Chennai to Munnar, Pondicherry, Mahabalipuram, or Sri Lanka using the 2027 India Holiday Calendar.",
    publishedIso: "2026-12-24",
    readTime: "4 min read",
    heroImage: "/images/journey-director/kerala.webp",
    heroAlt: "Misty green tea slopes in Munnar, a favourite short escape from Chennai",
    intro:
      "You do not need a ten-day leave balance to feel restored. From crisp hill stations to short 75-minute flights across the Palk Strait, Chennai is ideally placed for unhurried 2- to 4-day resets.",
    sections: [
      {
        heading: "1. Cool Tea Hills: Munnar (2N / 3D or 3N / 4D)",
        body: "An overnight private drive or short flight to Kochi puts you in Munnar’s mist-covered valleys by mid-morning—ideal for families wanting crisp air without long sightseeing checklists.",
      },
      {
        heading: "2. Quick International Long Weekend: Sri Lanka or Singapore",
        body: "With direct flights from Chennai under 4 hours, Colombo–Kandy or Singapore makes a seamless 3- to 4-day international break when paired with a single Friday or Monday public holiday.",
      },
      {
        heading: "3. Pair With Verified 2027 Long Weekends",
        body: "Stacking a single leave day next to Republic Day, Pongal, Good Friday, or Diwali turns a regular weekend into a calm 4- to 6-day family holiday.",
      },
    ],
    relatedDestinations: [
      { slug: "kerala", label: "Kerala (Munnar) Guide" },
      { slug: "sri-lanka", label: "Sri Lanka Guide" },
      { slug: "singapore", label: "Singapore Guide" },
    ],
    extraLinks: [{ href: "/holidays-2027", label: "Open 2027 India Holiday & Travel Calendar →" }],
  },
  {
    slug: "planning-your-first-international-trip-from-india",
    title: "Planning Your First International Trip from India",
    eyebrow: "First-Time Abroad · Practical Guide",
    metaTitle: "Planning Your First International Trip from India | Search My Vacation",
    metaDescription:
      "How to pick an easy first international destination from India, handle visas, time your flights, and avoid rushed multi-city itineraries.",
    publishedIso: "2026-12-24",
    readTime: "5 min read",
    heroImage: "/images/journey-director/singapore.webp",
    heroAlt: "Waterfront gardens and illuminated skyline in Singapore",
    intro:
      "Your first international holiday should feel exciting—not exhausting. Choosing short flight times, straightforward visa rules, and dependable private airport transfers removes 90% of first-trip stress.",
    sections: [
      {
        heading: "1. Start With Easy Flight & Visa Corridors",
        body: "Singapore, Malaysia, Dubai, Sri Lanka, Bali, and Vietnam offer direct or one-stop connectivity from major Indian hubs, clear e-Visa or visa-free entry, and familiar dining options.",
      },
      {
        heading: "2. Leave Buffer Between Check-In and Sightseeing",
        body: "Avoid scheduling heavy tours immediately after an overnight flight. A calm arrival afternoon keeps everyone—especially children and seniors—energised for the next four days.",
      },
      {
        heading: "3. Keep Passport Validity & Tax Rules Clear",
        body: "Ensure every traveller’s passport has at least 6 months validity from the return date, and review applicable GST and TCS rules transparently before confirming.",
      },
    ],
    relatedDestinations: [
      { slug: "singapore", label: "Singapore Guide" },
      { slug: "malaysia", label: "Malaysia Guide" },
      { slug: "dubai", label: "Dubai Guide" },
      { slug: "bali", label: "Bali Guide" },
    ],
  },
  {
    slug: "how-to-choose-a-family-holiday-that-works-for-everyone",
    title: "How to Choose a Family Holiday That Works for Everyone",
    eyebrow: "Multi-Generational Travel · Comfort",
    metaTitle: "How to Choose a Family Holiday That Works for Everyone | Search My Vacation",
    metaDescription:
      "Practical pacing tips for multi-generational family holidays—balancing senior comfort, children’s energy, and private transfers across India and Asia.",
    publishedIso: "2026-12-24",
    readTime: "4 min read",
    heroImage: "/images/journey-director/andaman.webp",
    heroAlt: "Calm turquoise shoreline in the Andaman Islands for family holidays",
    intro:
      "When grandparents, parents, and children travel together, the best itinerary is rarely the one with the longest list of monuments. It is the one where nobody feels rushed.",
    sections: [
      {
        heading: "1. Minimise Hotel Hopping",
        body: "Changing hotels every night wears out families quickly. Aim for 2–3 nights per base so mornings start calmly without repacking.",
      },
      {
        heading: "2. Match Transfer Times to Energy Levels",
        body: "Destinations like Andaman, Sri Lanka, Kerala, and Kashmir let you settle into scenic hubs with short day excursions and private vehicles that pause whenever you need.",
      },
      {
        heading: "3. Build One Unscheduled Afternoon",
        body: "A free afternoon by the beach, pool, or lake often becomes the memory the whole family talks about most.",
      },
    ],
    relatedDestinations: [
      { slug: "andaman", label: "Andaman Guide" },
      { slug: "kashmir", label: "Kashmir Guide" },
      { slug: "rajasthan", label: "Rajasthan Guide" },
    ],
  },
];

export function getInspirationGuideBySlug(slug: string): InspirationGuide | undefined {
  return INSPIRATION_GUIDES.find((g) => g.slug === slug);
}
