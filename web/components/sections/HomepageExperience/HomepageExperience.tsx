"use client";

import Image from "next/image";
import Link from "next/link";
import PhoneLinks from "@/components/contact/PhoneLinks";
import WhatsAppLink from "@/components/contact/WhatsAppLink";
import InspirationSurface from "@/components/discovery/InspirationSurface";
import { WishlistHeartButton } from "@/components/discovery/WishlistHeartButton";
import {
  HonestAdviceIcon,
  ListenFirstIcon,
  PersonalSupportIcon,
  ThoughtfulDesignIcon,
} from "@/components/icons/TrustIcons";
import TravellerStories from "@/components/sections/TravellerStories";
import TrustStrip from "@/components/sections/TrustStrip";
import { siteContact } from "@/config/contact.config";
import { ACTIVE_DESTINATION_SLUGS } from "@/config/destination-guides.config";
import { journeyCanonicalImage } from "@/config/destination-images.config";
import type { HomepageTravellerStory } from "@/lib/traveller-stories/getHomepageTravellerStories";

const destinations = [
  { name: "Kashmir", slug: "kashmir", region: "India · Mountains & valleys", copy: "For cool air, wide landscapes and a complete change of pace.", image: journeyCanonicalImage("kashmir").heroImage },
  { name: "Kerala", slug: "kerala", region: "India · Backwaters & hills", copy: "For unhurried days shaped by water, green space and gentle comfort.", image: journeyCanonicalImage("kerala").heroImage },
  { name: "Rajasthan", slug: "rajasthan", region: "India · Culture & heritage", copy: "For colour, history and stories that unfold at their own pace.", image: journeyCanonicalImage("rajasthan").heroImage },
  { name: "Andaman", slug: "andaman", region: "India · Islands & coast", copy: "For clear horizons and time spent close to the sea.", image: journeyCanonicalImage("andaman").heroImage },
  { name: "Bali", slug: "bali", region: "Indonesia · Ritual & renewal", copy: "For warm light, generous culture and moments of quiet discovery.", image: journeyCanonicalImage("bali").heroImage },
  { name: "Dubai", slug: "dubai", region: "United Arab Emirates · City & desert", copy: "For polished stays, striking contrasts and celebratory energy.", image: journeyCanonicalImage("dubai").heroImage },
  { name: "Singapore", slug: "singapore", region: "Singapore · City & gardens", copy: "For an easy rhythm of food, design and green spaces.", image: journeyCanonicalImage("singapore").heroImage },
  { name: "Malaysia", slug: "malaysia", region: "Malaysia · Culture & islands", copy: "For vibrant city energy, heritage streets and island warmth.", image: journeyCanonicalImage("malaysia").heroImage },
  { name: "Vietnam", slug: "vietnam", region: "Vietnam · Culture & discovery", copy: "For layered stories, vivid flavours and journeys full of perspective.", image: journeyCanonicalImage("vietnam").heroImage },
  { name: "Sri Lanka", slug: "sri-lanka", region: "Sri Lanka · Tea hills & coast", copy: "For misty hill country, gentle wildlife and unhurried coastal days.", image: journeyCanonicalImage("sri-lanka").heroImage },
] as const;

const trustPoints = [
  { icon: ListenFirstIcon, title: "We listen before recommending", copy: "Your reason for travelling matters before any destination is suggested." },
  { icon: ThoughtfulDesignIcon, title: "Every journey is thoughtfully designed", copy: "We shape possibilities around the people, pace and moments that matter." },
  { icon: HonestAdviceIcon, title: "Honest advice over quick sales", copy: "We are clear about what fits, what needs checking and where a compromise exists." },
  { icon: PersonalSupportIcon, title: "Personal support from your Journey Designer", copy: "A real person remains responsible for turning a possibility into a considered plan." },
] as const;

const inspiration = [
  { title: "Hidden sunrise experiences", copy: "Start a day somewhere still enough to remember it properly.", image: "/images/journey-passport/travel-styles/photography.webp" },
  { title: "Family-friendly escapes", copy: "Create room for every generation to enjoy the journey together.", image: "/images/journey-passport/companions/family.webp" },
  { title: "Slow travel ideas", copy: "Choose fewer places, stay a little longer and let the journey unfold.", image: "/images/journey-passport/travel-styles/relaxation.webp" },
  { title: "Weekend inspiration", copy: "A short change of scene can be the beginning of something restorative.", image: "/images/journey-passport/timing/within-next-month.webp" },
] as const;

const homepageInspiration = inspiration.slice(0, 3);

type HomepageExperienceProps = {
  travellerStories: HomepageTravellerStory[];
};

export default function HomepageExperience({ travellerStories }: HomepageExperienceProps) {
  return (
    <div className="bg-[#FFFDFC] text-[#2A211C] transition-colors duration-200 dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
      {/* R1.2-009 (Workstream 2 — Experiences vs Journey Mood Rationalisation):
          the "Journey Invitations" section ("Begin with what matters") that
          previously rendered here has been removed per DEC-R1.2-009 /
          DEC-R1.2-012 — it duplicated the Journey Mood Cards as a second,
          competing homepage entry point (see Arjun's R1.2-007 analysis).
          The implementation is preserved, not deleted — see
          `./JourneyInvitations.tsx` in this same directory — and can be
          reintroduced by importing and rendering `<JourneyInvitations />`
          here again if a future release calls for it. Destinations
          ("Places with possibility", directly below) is now the first
          section a visitor reaches after the Hero; `.layout-section`
          applies uniform padding-block regardless of position, so no
          spacing/rhythm adjustment was needed after the removal — see
          docs/09-Development/EBCR1.2-009-EXPERIENCES-RETIREMENT-IMPLEMENTATION.md
          for the full before/after review. */}

      <section className="bg-[#FFFDFC] layout-section dark:bg-[#0E0D0C]" aria-labelledby="destinations-heading"><div className="layout-container"><div className="layout-section-heading"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2A211C] dark:text-[#F5951C]">Places with possibility</p><h2 id="destinations-heading" className="mt-4 text-balance font-serif text-4xl leading-[1.06] tracking-[-0.045em] sm:text-5xl">Some places are worth beginning with.</h2><p className="mx-auto mt-4 max-w-2xl leading-7 text-[#2A211C] dark:text-white/80 md:mt-5 md:leading-8">Every destination has a different way of making you feel. These are a few places we love to begin with—each one can be shaped around your time, interests and way of travelling.</p></div><div className="mx-auto mt-8 grid max-w-[78rem] gap-4 sm:grid-cols-2 md:mt-12 md:gap-5 lg:grid-cols-5">{destinations.map((destination)=><article key={destination.name} className="group flex flex-col overflow-hidden rounded-[1.75rem] bg-[#2A211C] shadow-[0_14px_35px_rgba(84,52,17,.14)] dark:border dark:border-white/10 dark:bg-[#161412]"><div className="relative h-44 overflow-hidden md:h-auto md:aspect-[4/3]"><Image src={destination.image} alt={`Travel inspiration for ${destination.name}`} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" className="object-cover transition duration-700 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"/><div className="absolute right-3 top-3 z-10"><WishlistHeartButton slug={destination.slug} name={destination.name} regionLabel={destination.region} imageUrl={destination.image} /></div></div><div className="flex flex-1 flex-col p-5 text-white md:px-7 md:pb-8 md:pt-7"><p className="text-[0.68rem] font-bold uppercase leading-5 tracking-[.14em] text-[#F5951C]">{destination.region}</p><h3 className="mt-2 font-serif text-2xl leading-[1.1] md:mt-3 md:text-3xl">{destination.name}</h3><p className="mt-2.5 text-sm leading-6 text-white/82 md:mt-4 md:leading-7">{destination.copy}</p><Link href={ACTIVE_DESTINATION_SLUGS.has(destination.slug) ? `/destinations/${destination.slug}` : `/destinations#${destination.slug}`} className="mt-auto inline-flex pt-4 text-sm font-bold text-[#F5951C] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5951C] md:pt-6">Discover destination <span aria-hidden="true" className="ml-2">→</span></Link></div></article>)}</div><div className="mt-8 text-center md:mt-10"><Link href="/destinations" className="inline-flex rounded-full border border-[#F5951C] bg-white/55 px-6 py-3 text-sm font-bold text-[#2A211C] transition hover:bg-[#F5951C] hover:text-[#2A211C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C] dark:bg-white/10 dark:text-white dark:hover:text-[#0E0D0C]">Explore All Destinations <span aria-hidden="true" className="ml-2">→</span></Link></div></div></section>

      <section className="layout-section" aria-labelledby="trust-heading"><div className="layout-container grid gap-8 md:gap-12 lg:grid-cols-[.8fr_1.5fr]"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2A211C] dark:text-[#F5951C]">Travel confidence</p><h2 id="trust-heading" className="mt-4 font-serif text-4xl leading-[1.03] tracking-[-0.045em] sm:text-5xl">A journey begins with being understood.</h2><p className="mt-5 leading-7 text-[#2A211C] dark:text-white/80 md:mt-6 md:leading-8">We do not begin with what is easiest to sell. We begin with the person taking the journey.</p></div><div className="grid gap-3.5 sm:grid-cols-2 md:gap-4">{trustPoints.map((point)=><article key={point.title} className="rounded-[1.5rem] border border-[#e4d2b5] bg-white p-5 shadow-[0_10px_28px_rgba(91,55,18,.06)] dark:border-white/10 dark:bg-[#161412] md:p-7"><span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-[#f5e4c5] text-[#986328] dark:bg-[#F5951C]/15 dark:text-[#F5951C]"><point.icon className="size-5" /></span><h3 className="mt-4 text-xl font-semibold tracking-[-.02em] md:mt-6">{point.title}</h3><p className="mt-2.5 text-sm leading-6 text-[#2A211C] dark:text-white/75 md:mt-3 md:leading-7">{point.copy}</p></article>)}</div></div></section>

      <TravellerStories stories={travellerStories} />

      <TrustStrip />

      <InspirationSurface className="layout-section" aria-labelledby="inspiration-heading"><div className="layout-container"><div className="layout-section-heading"><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2A211C] dark:text-[#F5951C]">Travel inspiration</p><h2 id="inspiration-heading" className="mt-4 font-serif text-4xl leading-[1.06] tracking-[-0.045em] sm:text-5xl">A few ideas to carry with you.</h2><p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#2A211C] dark:text-white/80 md:mt-5 md:text-lg md:leading-8">Inspiration is not an itinerary. It is a way to notice the kind of experience you may be ready for.</p></div><div className="mx-auto mt-8 grid max-w-[72rem] gap-4 md:mt-12 md:grid-cols-2 md:gap-5 lg:grid-cols-3">{homepageInspiration.map((item)=><Link key={item.title} href="/travel-inspiration" className="group relative block min-h-[19rem] overflow-hidden rounded-[2rem] bg-[#2A211C] shadow-[0_18px_45px_rgba(86,55,22,0.14)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#F5951C] md:min-h-[27rem]"><Image src={item.image} alt={`Travel inspiration: ${item.title}`} fill sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition duration-700 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"/><div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(28,17,9,.92),rgba(28,17,9,.12)_76%)]" aria-hidden="true"/><div className="absolute inset-x-0 bottom-0 px-6 pb-6 pt-12 text-white md:px-8 md:pb-9 md:pt-16"><h3 className="font-serif text-2xl leading-[1.15]">{item.title}</h3><p className="mt-2.5 text-sm leading-6 text-white/85 md:mt-4 md:leading-7">{item.copy}</p><span className="mt-4 inline-flex text-sm font-bold text-[#F5951C] md:mt-6">Explore this idea <span aria-hidden="true" className="ml-2">→</span></span></div></Link>)}</div><div className="text-center"><Link href="/travel-inspiration" className="mt-8 inline-flex rounded-full border border-[#F5951C] bg-white/55 px-6 py-3 text-sm font-bold text-[#2A211C] transition hover:bg-[#F5951C] hover:text-[#2A211C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C] dark:bg-white/10 dark:text-white dark:hover:text-[#0E0D0C] md:mt-10">Explore All Inspiration <span aria-hidden="true" className="ml-2">→</span></Link></div></div></InspirationSurface>

      <section className="layout-section" aria-labelledby="about-preview-heading"><div className="layout-container grid overflow-hidden rounded-[2rem] bg-[linear-gradient(125deg,#f6e2bd,#FFFDFC_55%,#ead6b1)] dark:border dark:border-white/10 dark:bg-[linear-gradient(125deg,#241913,#161412_55%,#280336)] lg:grid-cols-[1.1fr_.9fr]"><div className="p-6 sm:p-12 lg:p-16"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#2A211C] dark:text-[#F5951C]">Our promise to you</p><h2 id="about-preview-heading" className="mt-4 max-w-xl font-serif text-4xl leading-[1.03] tracking-[-.045em] sm:text-5xl">More than a trip, it’s an Experience</h2><p className="mt-5 max-w-xl leading-7 text-[#2A211C] dark:text-white/80 md:mt-6 md:leading-8">Every traveller is unique. Every journey should be too. We listen before selling, guide honestly and keep people at the centre of every decision.</p><Link href="/about" className="mt-6 inline-flex rounded-full bg-[#F5951C] px-6 py-3 text-sm font-bold text-[#2A211C] transition hover:bg-[#F5951C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C] md:mt-8">Learn more about us <span aria-hidden="true" className="ml-2">→</span></Link></div><div className="relative min-h-[14rem] md:min-h-[20rem]"><Image src="/images/homepage/our-promise-planning.webp" alt="A journey planner listening to a traveller while they review a map together" fill sizes="(max-width: 1024px) 100vw, 45vw" className="object-cover"/></div></div></section>

      <section className="bg-[#FFFDFC] dark:bg-[#0E0D0C] layout-section" aria-labelledby="contact-preview-heading"><div className="layout-container grid gap-8 rounded-[2rem] bg-white dark:bg-[#161412] dark:border dark:border-white/10 p-6 shadow-[0_14px_40px_rgba(86,55,22,.08)] sm:p-12 md:gap-10 lg:grid-cols-[1.05fr_.95fr] lg:p-16"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#2A211C] dark:text-[#F5951C]">Begin a conversation</p><h2 id="contact-preview-heading" className="mt-4 font-serif text-4xl leading-[1.03] tracking-[-.045em] text-[#2A211C] dark:text-[#F5EFEA] sm:text-5xl">When you are ready, we are here.</h2><p className="mt-5 max-w-xl leading-8 text-[#2A211C] dark:text-white/80">Tell us what is on your mind. A Journey Designer can help you take the next thoughtful step.</p><div className="mt-8 flex flex-wrap items-center gap-4"><Link href="/journey-passport" className="inline-flex rounded-full bg-[#F5951C] px-7 py-3 text-sm font-bold text-[#2A211C] transition hover:bg-[#F5951C] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C]">Start planning your journey <span aria-hidden="true" className="ml-2">→</span></Link><Link href="/contact" className="inline-flex rounded-full border border-[#2A211C]/25 dark:border-white/25 bg-transparent px-6 py-3 text-sm font-semibold text-[#2A211C] dark:text-[#F5EFEA] transition hover:border-[#2A211C] dark:hover:border-white hover:bg-[#2A211C]/5 dark:hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2A211C]">Contact our team <span aria-hidden="true" className="ml-2">→</span></Link></div></div><address className="not-italic text-[#2A211C] dark:text-[#F5EFEA]"><dl className="grid gap-5"><div><dt className="text-xs font-bold uppercase tracking-[.14em] text-[#2A211C] dark:text-white/75">WhatsApp</dt><dd className="mt-2"><WhatsAppLink compact/></dd></div><div><dt className="text-xs font-bold uppercase tracking-[.14em] text-[#2A211C] dark:text-white/75">Phone</dt><dd className="mt-1"><PhoneLinks className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold text-[#2A211C] dark:text-[#F5EFEA]" linkClassName="inline-flex min-h-11 items-center font-semibold text-[#2A211C] dark:text-[#F5EFEA] underline decoration-[#F5951C] underline-offset-4 hover:text-[#F36523] dark:hover:text-[#F5951C]" /></dd></div><div><dt className="text-xs font-bold uppercase tracking-[.14em] text-[#2A211C] dark:text-white/75">Email</dt><dd className="mt-1"><a href={siteContact.emailHref} className="inline-flex min-h-11 items-center font-semibold text-[#2A211C] dark:text-[#F5EFEA] underline decoration-[#F5951C] underline-offset-4">{siteContact.email}</a></dd></div></dl></address></div></section>
      {/* <AmbientAudioPlayer /> mounted site-wide in RootLayout (HP-05) */}
    </div>
  );
}
