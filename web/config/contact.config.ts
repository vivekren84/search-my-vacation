export const siteContact = {
  phoneDisplay: "+91 89258 38541 / 42 / 43 / 44",
  phoneNumbers: [
    "+91 89258 38541",
    "+91 89258 38542",
    "+91 89258 38543",
    "+91 89258 38544",
  ] as const,
  phoneEntries: [
    { fullDisplay: "+91 89258 38541", shortDisplay: "+91 89258 38541", href: "tel:+918925838541" },
    { fullDisplay: "+91 89258 38542", shortDisplay: "38542", href: "tel:+918925838542" },
    { fullDisplay: "+91 89258 38543", shortDisplay: "38543", href: "tel:+918925838543" },
    { fullDisplay: "+91 89258 38544", shortDisplay: "38544", href: "tel:+918925838544" },
  ] as const,
  primaryPhoneSchema: "+91-89258-38541",
  primaryPhoneHref: "tel:+918925838541",
  whatsappHref: "https://wa.me/918925838541",
  email: "bookings@searchmyvacation.com",
  emailHref: "mailto:bookings@searchmyvacation.com",
  officeHours: "By prior appointment only. Monday–Saturday, 10:00 AM–7:00 PM IST.",
  googleReviewsUrl: "https://g.page/r/CeizepY2VZZ0EBM/review",
  /**
   * Release 1.1 — Footer Social Icons Finalisation: single canonical source
   * for SMV's official social profile URLs. Referenced only by
   * `components/contact/SocialLinks.tsx` — never hardcode these elsewhere.
   */
  socialLinks: {
    instagram: "https://www.instagram.com/searchmyvacation/",
    facebook: "https://www.facebook.com/searchmyvacation",
    youtube: "https://www.youtube.com/@SearchMyVacation",
  },
  address: {
    line1: "No.2, First Floor, Plot No.1",
    line2: "Ponniamman Koil Street",
    line3: "Madipakkam, Chennai - 600091",
    country: "India",
    streetAddress:
      "No.2, First Floor, Plot No.1, Ponniamman Koil Street",
    locality: "Madipakkam",
    city: "Chennai",
    region: "Tamil Nadu",
    postalCode: "600091",
    countryCode: "IN",
    fullDisplay:
      "No.2, First Floor, Plot No.1, Ponniamman Koil Street, Madipakkam, Chennai - 600091",
    displayLines: [
      "No.2, First Floor, Plot No.1",
      "Ponniamman Koil Street",
      "Madipakkam, Chennai - 600091",
      "India",
    ],
  },
} as const;
