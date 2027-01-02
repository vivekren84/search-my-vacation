/**
 * GSC Indexing Recovery Policy for Traveller Stories (R1.7.3).
 *
 * Keeps all approved stories live at HTTP 200 for human visitors on
 * `/traveller-stories`, while focusing Google's index and `sitemap.xml`
 * on the 17 strongest, non-overlapping flagship narratives.
 * Remaining approved stories emit `noindex, follow` and are excluded from `sitemap.xml`.
 */

export const INDEXED_STORY_SLUGS = new Set<string>([
  "heaven-on-earth",
  "a-quiet-family-escape-in-misty-munnar",
  "backwaters-beaches-and-beautiful-family-moments",
  "a-meaningful-spiritual-journey-to-guruvayur",
  "five-cities-across-rajasthan",
  "into-the-wild-our-ranthambore-adventure",
  "the-andaman-break-the-family-needed-most",
  "our-love-story-unfolded-in-bali",
  "a-family-getaway-filled-with-wonder-in-the-uae",
  "celebrating-love-across-malaysia-and-singapore",
  "a-first-girls-only-international-adventure",
  "three-generations-one-unforgettable-sri-lanka-journey",
  "faith-family-and-the-colors-of-gujarat",
  "making-mountain-memories-in-kullu-and-manali",
  "a-mountain-holiday-the-whole-family-loved",
  "three-generations-one-incredible-karnataka-journey",
  "mountains-snowfall-and-our-first-family-adventure-together",
]);

export const STORY_DISPLAY_TITLE_OVERRIDES: Record<string, string> = {
  "heaven-on-earth": "Heaven on Earth: A Family Journey Through Kashmir",
  "a-first-girls-only-international-adventure":
    "A First Girls-Only International Adventure in Malaysia",
  "a-mountain-holiday-the-whole-family-loved":
    "A Mountain Holiday the Whole Family Loved in Shimla & Manali",
  "mountains-snowfall-and-our-first-family-adventure-together":
    "Mountains, Snowfall and Our First Family Adventure in Amritsar, Dalhousie & Dharamshala",
};

export function isStoryIndexed(slug: string): boolean {
  return INDEXED_STORY_SLUGS.has(slug);
}

export function getStoryDisplayTitle(slug: string, rawTitle: string): string {
  return STORY_DISPLAY_TITLE_OVERRIDES[slug] || rawTitle;
}
