export interface DestinationSampleDay {
  day: string;
  title: string;
  summary: string;
}

export interface DestinationFaq {
  question: string;
  answer: string;
}

export interface DestinationStoryLink {
  slug: string;
  title: string;
  traveller: string;
}

export interface DestinationGuide {
  slug: string;
  title: string;
  regionLabel: string;
  isInternational: boolean;
  heroImage: string;
  heroAlt: string;
  metaTitle: string;
  metaDescription: string;
  headline: string;
  intro: string;
  bestTime: string;
  keyPlaces: readonly string[];
  sampleDays: readonly DestinationSampleDay[];
  faqs: readonly DestinationFaq[];
  relatedSlugs: readonly string[];
  storyLinks: readonly DestinationStoryLink[];
  startingFromLandInr?: number | null;
  startingFromNightsLabel?: string | null;
  startingFromBasis?: string | null;
  includesGst?: boolean;
  excludesTcs?: boolean;
  taxesNote?: string | null;
}

const DOMESTIC_TAX_NOTE =
  "Includes GST. Flights booked separately at actuals. Exact quotes depend on travel dates, stay category, and traveller count.";
const INTERNATIONAL_TAX_NOTE =
  "Includes GST; excludes TCS (applicable as per prevailing regulations). Flights booked separately at actuals. Exact quotes depend on travel dates, stay category, and traveller count.";

export const DESTINATION_GUIDES: readonly DestinationGuide[] = [
  {
    slug: "kashmir",
    title: "Kashmir",
    regionLabel: "India · Mountains & Valleys",
    isInternational: false,
    heroImage: "/images/journey-director/kashmir.webp",
    heroAlt: "Sunlit alpine valley and lake views in Kashmir",
    metaTitle: "Customised Kashmir Holiday Packages",
    metaDescription:
      "Plan a thoughtfully paced Kashmir family or couple journey across Srinagar, Gulmarg, and Pahalgam with private transfers and curated stays.",
    headline: "Customised Kashmir Holiday Packages",
    intro:
      "Kashmir rewards unhurried mornings—houseboat tea on Dal Lake, pine-lined walks in Pahalgam, and crisp gondola views above Gulmarg. We shape your route around your family’s comfort and season.",
    bestTime: "March–June for blooming meadows and pleasant days; December–February for snow experiences.",
    keyPlaces: ["Srinagar & Dal Lake", "Gulmarg Gondola", "Pahalgam & Betaab Valley", "Sonamarg"],
    sampleDays: [
      { day: "Day 1", title: "Srinagar Arrival & Shikara Sunset", summary: "Airport pickup, check-in, and a calm evening shikara glide across Dal Lake." },
      { day: "Day 2", title: "Gulmarg Alpine Meadows", summary: "Scenic drive to Gulmarg with optional Phase 1 & 2 Gondola rides." },
      { day: "Day 3", title: "Pahalgam Valley Drive", summary: "Saffron fields en route to riverside walks in Pahalgam." },
      { day: "Day 4", title: "Aru & Betaab Valley", summary: "Unhurried morning exploration before returning to Srinagar." },
      { day: "Day 5", title: "Mughal Gardens & Departure", summary: "Nishat and Shalimar Gardens before your airport transfer." },
    ],
    faqs: [
      { question: "Is Kashmir comfortable for senior citizens and young children?", answer: "Yes. We pace drives carefully, choose heated stays in winter, and keep acclimatisation gentle." },
      { question: "Are flights included in the starting land package?", answer: "No. Land journeys exclude flights so we can pair your preferred departure city and airline timings separately at actuals." },
    ],
    relatedSlugs: ["kerala", "rajasthan", "andaman"],
    storyLinks: [
      {
        slug: "heaven-on-earth",
        title: "Heaven on Earth: A Family Journey Through Kashmir",
        traveller: "SMV Traveller",
      },
    ],
    startingFromLandInr: 16999,
    startingFromNightsLabel: "4N / 5D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: false,
    taxesNote: DOMESTIC_TAX_NOTE,
  },
  {
    slug: "kerala",
    title: "Kerala",
    regionLabel: "India · Backwaters & Hills",
    isInternational: false,
    heroImage: "/images/journey-director/kerala.webp",
    heroAlt: "Misty green tea estates and tranquil waters in Kerala",
    metaTitle: "Customised Kerala & Munnar Holiday Packages",
    metaDescription:
      "Bespoke Kerala and Munnar holidays with tea-estate walks, backwater cruises, and private chauffeur-driven comfort.",
    headline: "Customised Kerala Holiday Packages",
    intro:
      "From Munnar’s mist-draped tea hills to Alleppey’s quiet backwaters, Kerala lets every generation travel at ease with short, scenic drives and restorative stays.",
    bestTime: "September–March for crisp hill mornings and calm backwater cruising; June–August for lush monsoon retreats.",
    keyPlaces: ["Munnar Tea Estates", "Eravikulam & Top Station", "Thekkady Spice Hills", "Alleppey Backwaters"],
    sampleDays: [
      { day: "Day 1", title: "Kochi to Munnar Hills", summary: "Private pickup from Kochi, waterfall stops, and evening check-in amid tea gardens." },
      { day: "Day 2", title: "Munnar Sightseeing & Tea Museum", summary: "Mattupetty Dam, Echo Point, and a guided tea-tasting walk." },
      { day: "Day 3", title: "Morning Mist & Return", summary: "Unhurried breakfast overlooking the valley before your return drive to Kochi." },
    ],
    faqs: [
      { question: "What does the ₹11,999 starting anchor cover?", answer: "It covers a 2N/3D Munnar-only normal-season 3-Star Comfort land journey per person on twin-sharing, including GST. Longer Munnar + Alleppey circuits are quoted to your dates." },
      { question: "Can we combine Munnar with Alleppey or Kovalam?", answer: "Yes, most families extend to 4N/5D or 5N/6D to include a private houseboat or coastal stay." },
    ],
    relatedSlugs: ["andaman", "sri-lanka", "kashmir"],
    storyLinks: [
      {
        slug: "a-quiet-family-escape-in-misty-munnar",
        title: "A quiet family escape in misty Munnar",
        traveller: "Sudharsan",
      },
      {
        slug: "backwaters-beaches-and-beautiful-family-moments",
        title: "Backwaters, Beaches and Beautiful Family Moments",
        traveller: "SMV Family",
      },
    ],
    startingFromLandInr: 11999,
    startingFromNightsLabel: "2N / 3D (Munnar only)",
    startingFromBasis: "Normal season · Munnar only · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: false,
    taxesNote: DOMESTIC_TAX_NOTE,
  },
  {
    slug: "rajasthan",
    title: "Rajasthan",
    regionLabel: "India · Heritage",
    isInternational: false,
    heroImage: "/images/journey-director/rajasthan.webp",
    heroAlt: "Golden sandstone fort and heritage architecture in Rajasthan",
    metaTitle: "Customised Rajasthan Holiday Packages",
    metaDescription:
      "Curated Jaipur, Jodhpur, and Udaipur journeys with heritage stays, private drivers, and unhurried cultural discovery.",
    headline: "Customised Rajasthan Holiday Packages",
    intro:
      "Experience Rajasthan’s royal cities without rushing—Jaipur’s pink sandstone courtyards, Jodhpur’s blue-walled lanes, and Udaipur’s sunset lakes arranged with private transfers throughout.",
    bestTime: "October–March for pleasant daytime sightseeing and cool desert evenings.",
    keyPlaces: ["Jaipur (Amber & City Palace)", "Jodhpur (Mehrangarh Fort)", "Udaipur (Lake Pichola)", "Ranthambore (Optional)"],
    sampleDays: [
      { day: "Day 1–2", title: "Jaipur Heritage & Artisans", summary: "Amber Fort morning visit, Hawa Mahal, and curated local craft walks." },
      { day: "Day 3–4", title: "Jodhpur Blue City", summary: "Drive to Jodhpur, Mehrangarh Fort audio tour, and old-city clocktower market." },
      { day: "Day 5–7", title: "Udaipur Lakes & Departure", summary: "Ranakpur en route to Udaipur, Lake Pichola boat ride, and City Palace before departure." },
    ],
    faqs: [
      { question: "Which cities are included in the ₹34,999 starting package?", answer: "The 6N/7D normal-season anchor covers Jaipur, Jodhpur, and Udaipur on twin-sharing with private cab transfers." },
      { question: "Can we include Jaisalmer or Ranthambore?", answer: "Yes, we customise circuits to add desert camps or wildlife safaris based on your preferred pace." },
    ],
    relatedSlugs: ["kashmir", "kerala", "dubai"],
    storyLinks: [
      {
        slug: "five-cities-across-rajasthan",
        title: "Five cities across Rajasthan",
        traveller: "Karthik Ramanathan",
      },
      {
        slug: "into-the-wild-our-ranthambore-adventure",
        title: "Into the Wild: Our Ranthambore Adventure",
        traveller: "SMV Traveller",
      },
    ],
    startingFromLandInr: 34999,
    startingFromNightsLabel: "6N / 7D (Jaipur, Jodhpur & Udaipur)",
    startingFromBasis: "Normal season · Jaipur, Jodhpur & Udaipur · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: false,
    taxesNote: DOMESTIC_TAX_NOTE,
  },
  {
    slug: "andaman",
    title: "Andaman",
    regionLabel: "India · Islands",
    isInternational: false,
    heroImage: "/images/journey-director/andaman.webp",
    heroAlt: "Turquoise water and white sandy beach in the Andaman Islands",
    metaTitle: "Customised Andaman Holiday Packages",
    metaDescription:
      "Plan a seamless Andaman Islands getaway across Port Blair, Havelock, and Neil Island with pre-booked ferries and beachfront stays.",
    headline: "Customised Andaman Holiday Packages",
    intro:
      "Crystal-clear lagoons, coral reefs, and unhurried island mornings—our Andaman journeys handle every inter-island ferry, port transfer, and beachfront stay so your family only focuses on the sea.",
    bestTime: "October–May for calm seas, clear snorkelling visibility, and sunny beach days.",
    keyPlaces: ["Port Blair & Cellular Jail", "Havelock (Swaraj Dweep) & Radhanagar Beach", "Elephant Beach Snorkelling", "Neil Island (Shaheed Dweep)"],
    sampleDays: [
      { day: "Day 1", title: "Port Blair Arrival", summary: "Airport transfer, Corbyn’s Cove, and evening Sound & Light show at Cellular Jail." },
      { day: "Day 2–3", title: "Havelock Island & Radhanagar", summary: "Private cruise ferry to Havelock, Radhanagar sunset, and morning coral snorkelling." },
      { day: "Day 4", title: "Neil Island Natural Bridge", summary: "Relaxed coastal exploration at Bharatpur and Laxmanpur beaches." },
      { day: "Day 5", title: "Return Ferry & Departure", summary: "Morning ferry back to Port Blair for your flight home." },
    ],
    faqs: [
      { question: "Are inter-island ferries included in the land package?", answer: "Yes, confirmed private cruise ferry tickets and port transfers between Port Blair, Havelock, and Neil are built into your land itinerary." },
      { question: "Is Andaman suitable for non-swimmers?", answer: "Absolutely—glass-bottom boat rides, shallow reef walks, and serene sunset beaches suit all ages." },
    ],
    relatedSlugs: ["kerala", "bali", "sri-lanka"],
    storyLinks: [
      {
        slug: "the-andaman-break-the-family-needed-most",
        title: "The Andaman break the family needed most",
        traveller: "Sathya & Karthik",
      },
    ],
    startingFromLandInr: 24999,
    startingFromNightsLabel: "4N / 5D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: false,
    taxesNote: DOMESTIC_TAX_NOTE,
  },
  {
    slug: "bali",
    title: "Bali",
    regionLabel: "Indonesia · Ritual & Renewal",
    isInternational: true,
    heroImage: "/images/journey-director/bali.webp",
    heroAlt: "Golden hour rice terraces and temple architecture in Bali",
    metaTitle: "Customised Bali Holiday Packages",
    metaDescription:
      "Bespoke Bali itineraries pairing Ubud’s jungle calm with Seminyak, Uluwatu, or Nusa Penida coastal days—guided by private drivers.",
    headline: "Customised Bali Holiday Packages",
    intro:
      "Bali blends misty rice terraces, temple rituals, and sunlit ocean cliffs. We pair peaceful Ubud mornings with coastal stays and private English-speaking drivers so you travel effortlessly.",
    bestTime: "April–October for dry, sunny weather; great year-round for villa retreats.",
    keyPlaces: ["Ubud Rice Terraces & Monkey Forest", "Kintamani & Tirta Empul", "Uluwatu Cliff Temple", "Nusa Penida Day Trip"],
    sampleDays: [
      { day: "Day 1–2", title: "Ubud Hills & Sacred Springs", summary: "Private airport pickup, Tegalalang rice terraces, and Tirta Empul water temple." },
      { day: "Day 3", title: "Nusa Penida Island", summary: "Fast-boat day excursion to Kelingking and Crystal Bay." },
      { day: "Day 4–5", title: "Southern Coast & Uluwatu Sunset", summary: "Beachside leisure, Uluwatu Kecak dance, and Jimbaran sunset dinner." },
      { day: "Day 6", title: "Leisure Morning & Departure", summary: "Final Balinese coffee and spa pause before your airport drop." },
    ],
    faqs: [
      { question: "Do Indian travellers get Visa on Arrival in Bali?", answer: "Yes, Indonesia offers Visa on Arrival (and e-VOA) for Indian passport holders with at least 6 months validity." },
      { question: "How do GST and TCS apply to Bali land packages?", answer: "Our starting anchor includes GST; TCS applies separately on international packages as per prevailing Indian tax regulations." },
    ],
    relatedSlugs: ["vietnam", "singapore", "malaysia"],
    storyLinks: [
      {
        slug: "our-love-story-unfolded-in-bali",
        title: "Our Love Story Unfolded in Bali",
        traveller: "SMV Couple",
      },
    ],
    startingFromLandInr: 34999,
    startingFromNightsLabel: "5N / 6D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
  {
    slug: "dubai",
    title: "Dubai",
    regionLabel: "United Arab Emirates · City & Desert",
    isInternational: true,
    heroImage: "/images/journey-director/dubai.webp",
    heroAlt: "Dubai skyline and golden desert dunes at sunset",
    metaTitle: "Customised Dubai Holiday Packages",
    metaDescription:
      "Tailored Dubai & Abu Dhabi family holidays with Burj Khalifa, desert safaris, Dubai Frame, and seamless visa + transfer support.",
    headline: "Customised Dubai Holiday Packages",
    intro:
      "Easy 4-hour flights from India, spotless family attractions, and golden desert evenings—Dubai is effortless when timed right with pre-booked attraction slots and private transfers.",
    bestTime: "November–March for outdoor promenades, Miracle Garden, and Global Village; great indoor experiences year-round.",
    keyPlaces: ["Burj Khalifa & Dubai Mall", "Evening Desert Safari", "Dubai Marina & Palm Jumeirah", "Abu Dhabi Day Trip"],
    sampleDays: [
      { day: "Day 1", title: "Arrival & Marina Dhow Cruise", summary: "Private airport transfer and relaxed evening cruise along Dubai Marina." },
      { day: "Day 2", title: "Old Dubai, Frame & Burj Khalifa", summary: "Al Fahidi creek abra ride, Dubai Frame, and At The Top sunset views." },
      { day: "Day 3", title: "Golden Desert Safari", summary: "Morning leisure followed by afternoon dune bashing and desert camp dinner." },
      { day: "Day 4", title: "Abu Dhabi Grand Mosque & Yas", summary: "Full-day private excursion to Sheikh Zayed Grand Mosque and Yas Island." },
      { day: "Day 5", title: "Souk Shopping & Departure", summary: "Last-minute gold/spice souk visit before your airport transfer." },
    ],
    faqs: [
      { question: "Can Search My Vacation assist with Dubai tourist visas?", answer: "Yes, we guide and coordinate UAE tourist visa documentation alongside your land itinerary." },
      { question: "Is Abu Dhabi easy to add to a 4N/5D Dubai trip?", answer: "Yes, it is a comfortable 90-minute private highway drive each way." },
    ],
    relatedSlugs: ["singapore", "rajasthan", "malaysia"],
    storyLinks: [
      {
        slug: "a-family-getaway-filled-with-wonder-in-the-uae",
        title: "A Family Getaway Filled with Wonder in the UAE",
        traveller: "SMV Family",
      },
    ],
    startingFromLandInr: 32799,
    startingFromNightsLabel: "4N / 5D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
  {
    slug: "singapore",
    title: "Singapore",
    regionLabel: "Singapore · City & Gardens",
    isInternational: true,
    heroImage: "/images/journey-director/singapore.webp",
    heroAlt: "Gardens by the Bay supertrees and waterfront skyline in Singapore",
    metaTitle: "Customised Singapore Holiday Packages",
    metaDescription:
      "Smooth 2N/3D short breaks and family Singapore holidays covering Marina Bay, Gardens by the Bay, Sentosa, and Night Safari.",
    headline: "Customised Singapore Holiday Packages",
    intro:
      "Clean, walkable, and endlessly engaging for both kids and grandparents—Singapore packs world-class botanical domes, waterfront light shows, and Sentosa island fun into a seamless short break.",
    bestTime: "Year-round destination; February–April and July–September offer lively festivals and pleasant evenings.",
    keyPlaces: ["Gardens by the Bay", "Sentosa Island & Universal Studios", "Night Safari & Mandai", "Marina Bay Sands SkyPark"],
    sampleDays: [
      { day: "Day 1", title: "Arrival & Gardens by the Bay", summary: "Airport transfer, Cloud Forest & Flower Dome, and evening Supertree light show." },
      { day: "Day 2", title: "Sentosa Island Experience", summary: "Cable car to Sentosa, S.E.A. Aquarium or Universal Studios, and Wings of Time." },
      { day: "Day 3", title: "Orchard & Departure", summary: "Morning city orientation and Jewel Changi visit before your flight." },
    ],
    faqs: [
      { question: "Can Singapore be paired with Malaysia in one holiday?", answer: "Yes, many families combine 3N Singapore with 2N–3N Kuala Lumpur via a seamless coach or short flight." },
      { question: "Are Singapore e-Visas arranged?", answer: "Yes, we assist with authorised visa documentation and arrival card checklists ahead of travel." },
    ],
    relatedSlugs: ["malaysia", "bali", "dubai"],
    storyLinks: [
      {
        slug: "celebrating-love-across-malaysia-and-singapore",
        title: "Celebrating love across Malaysia and Singapore",
        traveller: "Vidhya Lakshmi",
      },
    ],
    startingFromLandInr: 27999,
    startingFromNightsLabel: "2N / 3D",
    startingFromBasis: "Normal season · Short break · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
  {
    slug: "malaysia",
    title: "Malaysia",
    regionLabel: "Malaysia · Cities & Coast",
    isInternational: true,
    heroImage: "/images/journey-director/malaysia.webp",
    heroAlt: "Petronas Twin Towers illuminated at twilight in Kuala Lumpur, Malaysia",
    metaTitle: "Customised Malaysia Holiday Packages",
    metaDescription:
      "Curated 3N/4D Kuala Lumpur and Malacca day-trip holidays—plus custom Genting Highlands or multi-country Singapore extensions.",
    headline: "Customised Malaysia Holiday Packages",
    intro:
      "From Kuala Lumpur’s Petronas skyline and Batu Caves to Malacca’s UNESCO heritage lanes, Malaysia delivers rich food, warm hospitality, and effortless comfort just a short flight from South India.",
    bestTime: "Year-round for Kuala Lumpur & Malacca; December–April is especially pleasant on the west coast.",
    keyPlaces: ["Kuala Lumpur & Petronas Towers", "Batu Caves & Genting Highlands", "UNESCO Malacca Day Trip", "Putrajaya"],
    sampleDays: [
      { day: "Day 1", title: "Kuala Lumpur Arrival", summary: "Private KLIA pickup, hotel check-in, and Bukit Bintang / KLCC evening walk." },
      { day: "Day 2", title: "Batu Caves & Genting Highlands", summary: "Morning Batu Caves visit followed by Awana SkyWay cable car to Genting." },
      { day: "Day 3", title: "Historic Malacca Day Trip", summary: "Guided day excursion to Jonker Street, Dutch Square, and river cruise." },
      { day: "Day 4", title: "City Souvenirs & Departure", summary: "Central Market stop and private transfer to the airport." },
    ],
    faqs: [
      { question: "What is included in the ₹26,999 Malaysia starting package?", answer: "It covers a 3N/4D Kuala Lumpur stay with a guided day trip to Malacca on twin-sharing (3-Star Comfort, Incl. GST, Excl. TCS); Langkawi is excluded and quoted separately if added." },
      { question: "Do Indian citizens need a visa for Malaysia?", answer: "Indian passport holders currently enjoy visa-free entry into Malaysia (subject to MDAC digital arrival card submission and prevailing immigration rules)." },
    ],
    relatedSlugs: ["singapore", "vietnam", "bali"],
    storyLinks: [
      {
        slug: "celebrating-love-across-malaysia-and-singapore",
        title: "Celebrating love across Malaysia and Singapore",
        traveller: "Vidhya Lakshmi",
      },
      {
        slug: "a-first-girls-only-international-adventure",
        title: "A First Girls-Only International Adventure in Malaysia",
        traveller: "SMV Group",
      },
    ],
    startingFromLandInr: 26999,
    startingFromNightsLabel: "3N / 4D (Kuala Lumpur & Malacca)",
    startingFromBasis: "Normal season · Kuala Lumpur & day trip to Malacca (excludes Langkawi) · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
  {
    slug: "vietnam",
    title: "Vietnam",
    regionLabel: "Vietnam · Culture & Discovery",
    isInternational: true,
    heroImage: "/images/journey-director/vietnam.webp",
    heroAlt: "Emerald limestone karsts and wooden boats in Ha Long Bay, Vietnam",
    metaTitle: "Customised Vietnam Holiday Packages",
    metaDescription:
      "Bespoke Vietnam itineraries across Hanoi, Ha Long Bay, Da Nang, Hoi An, and Ho Chi Minh City with private guides and boutique comfort.",
    headline: "Customised Vietnam Holiday Packages",
    intro:
      "Lantern-lit streets in Hoi An, limestone peaks rising from Ha Long Bay, and vibrant café culture in Hanoi—Vietnam offers extraordinary depth and value when routed smoothly from north to south.",
    bestTime: "February–April and September–November for balanced weather across north and central Vietnam.",
    keyPlaces: ["Hanoi Old Quarter", "Ha Long Bay Day/Overnight Cruise", "Da Nang & Ba Na Hills", "Hoi An Ancient Town"],
    sampleDays: [
      { day: "Day 1", title: "Hanoi Arrival & Old Quarter", summary: "Private airport transfer, cyclo/walking tour, and lakeside evening." },
      { day: "Day 2", title: "Ha Long Bay Cruise", summary: "Full-day limestone bay cruise with cave walk and kayaking." },
      { day: "Day 3–4", title: "Da Nang & Hoi An Lanterns", summary: "Short domestic hop to Da Nang, Ba Na Hills Golden Bridge, and Hoi An evening." },
      { day: "Day 5", title: "Coconut Forest & Marble Mountains", summary: "Basket-boat experience and artisan village visits." },
      { day: "Day 6", title: "Departure from Da Nang / Hanoi", summary: "Private airport transfer aligned to your return flight." },
    ],
    faqs: [
      { question: "Is vegetarian or Indian food easy to find in Vietnam?", answer: "Yes, Hanoi, Da Nang, and Ho Chi Minh City have plenty of Indian and vegetarian restaurants alongside fresh local dishes." },
      { question: "How does Vietnam e-Visa work for Indian travellers?", answer: "Vietnam issues a straightforward online e-Visa; we provide step-by-step document guidance before departure." },
    ],
    relatedSlugs: ["bali", "malaysia", "sri-lanka"],
    storyLinks: [],
    startingFromLandInr: 46699,
    startingFromNightsLabel: "5N / 6D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
  {
    slug: "sri-lanka",
    title: "Sri Lanka",
    regionLabel: "Sri Lanka · Coast & Culture",
    isInternational: true,
    heroImage: "/images/journey-director/sri-lanka.webp",
    heroAlt: "Golden coastline and palm-lined fort ramparts in Sri Lanka",
    metaTitle: "Customised Sri Lanka Holiday Packages",
    metaDescription:
      "Multi-generational Sri Lanka journeys across Sigiriya, Kandy, Nuwara Eliya, Bentota, and Colombo with dedicated private chauffeur-guides.",
    headline: "Customised Sri Lanka Holiday Packages",
    intro:
      "Just over an hour’s flight from South India, Sri Lanka brings ancient rock fortresses, cool tea estates, wildlife parks, and calm golden beaches together with one dedicated chauffeur-guide throughout.",
    bestTime: "December–April for the west/south coast & hill country; May–September for the cultural triangle & east coast.",
    keyPlaces: ["Pinnawala & Kandy Temple of the Tooth", "Nuwara Eliya Tea Hills", "Bentota Coast & Turtle Hatchery", "Colombo City & Galle Fort"],
    sampleDays: [
      { day: "Day 1", title: "Colombo Arrival to Kandy", summary: "Airport welcome, Pinnawala stop, and evening cultural show in Kandy." },
      { day: "Day 2", title: "Kandy & Peradeniya Gardens", summary: "Temple of the Tooth Relic and Royal Botanical Gardens." },
      { day: "Day 3", title: "Nuwara Eliya Tea Country", summary: "Ramboda Falls, tea factory visit, and cool highland evening." },
      { day: "Day 4–5", title: "Bentota Coast & Galle", summary: "Madu River boat safari, coastal relaxation, and historic Galle Fort." },
      { day: "Day 6", title: "Colombo & Departure", summary: "Brief Colombo orientation before your airport transfer." },
    ],
    faqs: [
      { question: "Is Sri Lanka good for multi-generational families?", answer: "Yes—our Sri Lanka journeys are a favourite for three-generation trips because a single comfortable vehicle stays with your family all week." },
      { question: "Can Ramayana trail sites be included?", answer: "Yes, we regularly weave Nuwara Eliya, Hakgala, and Sita Amman sites into custom cultural circuits." },
    ],
    relatedSlugs: ["kerala", "andaman", "malaysia"],
    storyLinks: [
      {
        slug: "three-generations-one-unforgettable-sri-lanka-journey",
        title: "Three generations, one unforgettable Sri Lanka journey",
        traveller: "Lakshmi Narayanan",
      },
    ],
    startingFromLandInr: 48999,
    startingFromNightsLabel: "5N / 6D",
    startingFromBasis: "Normal season · Per person on twin-sharing (2 adults) · 3-Star Comfort All-In Curated Land Journey",
    includesGst: true,
    excludesTcs: true,
    taxesNote: INTERNATIONAL_TAX_NOTE,
  },
];

export const ACTIVE_DESTINATION_SLUGS = new Set(DESTINATION_GUIDES.map((d) => d.slug));

export function getDestinationGuideBySlug(slug: string): DestinationGuide | undefined {
  return DESTINATION_GUIDES.find((d) => d.slug === slug);
}
