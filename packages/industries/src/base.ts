import type { FieldDef, StepDef } from "./types";

const opt = (...labels: string[]) => labels.map((l) => ({ value: l.toLowerCase().replace(/[^a-z0-9]+/g, "_"), label: l }));

export const INDUSTRY_OPTIONS = [
  { value: "dental", label: "Dental Clinic" },
  { value: "restaurant", label: "Restaurant" },
  { value: "law", label: "Law Firm" },
  { value: "spa", label: "Spa & Wellness" },
  { value: "trades", label: "Home Services & Trades" },
  { value: "nonprofit", label: "Charity & Non-Profit" },
];

export const STEP_BASICS: StepDef = {
  id: "basics",
  title: "Business basics",
  description: "Tell us who you are and how customers reach you.",
  weight: 25,
  fields: [
    { id: "business.name", label: "Business name", type: "text", required: true, max: 80 },
    { id: "business.industry", label: "Industry", type: "select", required: true, options: INDUSTRY_OPTIONS },
    { id: "business.tagline", label: "Tagline", type: "text", aiWrite: true, max: 80, placeholder: "e.g. Gentle care for the whole family" },
    {
      id: "business.about",
      label: "About the business",
      type: "textarea",
      required: true,
      aiWrite: true,
      help: "Your story and what makes you different.",
    },
    { id: "business.founded", label: "Year founded", type: "number", min: 1800, max: 2100 },
    { id: "business.phone", label: "Phone", type: "phone", required: true },
    { id: "business.email", label: "Email", type: "email", required: true },
    { id: "business.address", label: "Address", type: "textarea", help: "One location per line." },
    { id: "business.hours", label: "Business hours", type: "hours" },
    { id: "business.serviceArea", label: "Service area", type: "text", placeholder: "e.g. Austin & Round Rock" },
  ],
};

export const STEP_BRAND: StepDef = {
  id: "brand",
  title: "Brand & style",
  description: "How should your website look and feel?",
  weight: 15,
  fields: [
    {
      id: "site.mode",
      label: "Website design",
      type: "select",
      options: [
        { value: "new", label: "Design a new website for me" },
        { value: "clone", label: "Keep my current website's design (we write new content)" },
      ],
      help: "Keep the design: we rebuild your current site's look in WordPress and write fresh content from this form. No design review step.",
    },
    {
      id: "site.cloneUrl",
      label: "Current website address",
      type: "url",
      required: true,
      placeholder: "https://www.example.com",
      showIf: { field: "site.mode", equals: "clone" },
    },
    { id: "brand.logo", label: "Logo", type: "upload", accept: "image/svg+xml,image/png,image/jpeg,image/webp", help: "SVG or PNG preferred. No logo? We'll design a text logo." },
    { id: "brand.colors", label: "Brand colors", type: "colors", max: 3, help: "Leave empty if you don't have brand colors." },
    {
      id: "brand.style",
      label: "Style keywords",
      type: "multiselect",
      required: true,
      min: 1,
      max: 3,
      options: opt("Modern", "Classic", "Bold", "Minimal", "Playful", "Luxury", "Warm", "Clinical", "Natural"),
    },
    {
      id: "brand.likes",
      label: "Websites you like",
      type: "repeater",
      max: 3,
      itemFields: [
        { id: "url", label: "Website URL", type: "url" },
        { id: "note", label: "What you like about it", type: "text" },
      ],
    },
    {
      id: "brand.dislikes",
      label: "Websites you don't like",
      type: "repeater",
      max: 2,
      itemFields: [
        { id: "url", label: "Website URL", type: "url" },
        { id: "note", label: "What you don't like", type: "text" },
      ],
    },
    {
      id: "brand.photos",
      label: "Photos",
      type: "uploads",
      accept: "image/*",
      max: 30,
      help: "Team, location, products, your work. Real photos make a much better site.",
      tags: opt("Team", "Location", "Product", "Other"),
    },
  ],
};

export const STEP_GOALS: StepDef = {
  id: "goals",
  title: "Goals & audience",
  weight: 15,
  fields: [
    {
      id: "goals.main",
      label: "Main goal of the website",
      type: "select",
      required: true,
      options: opt("Phone calls", "Bookings", "Online orders", "Contact form leads", "Visit location", "Donations"),
    },
    { id: "goals.bookingUrl", label: "Booking / ordering link", type: "url", placeholder: "e.g. Zocdoc, OpenTable, Calendly, or your donation page" },
    { id: "goals.audience", label: "Target customers", type: "textarea", required: true, aiWrite: true },
    { id: "goals.usps", label: "Why customers choose you", type: "list", required: true, min: 3, max: 6 },
    { id: "goals.competitors", label: "Competitor websites", type: "list", max: 3 },
  ],
};

export const STEP_PAGES: StepDef = {
  id: "pages",
  title: "Pages",
  description: "We've picked the pages most businesses like yours need. Add or remove any.",
  weight: 0,
  fields: [{ id: "pages.selected", label: "Pages", type: "pages", required: true, max: 8 }],
};

/** Common page-content blocks; industries pick which ones apply. */
export const BLOCK_SERVICES = (label = "Services"): FieldDef => ({
  id: "content.services",
  label,
  type: "repeater",
  max: 20,
  itemFields: [
    { id: "name", label: "Name", type: "text", required: true },
    { id: "description", label: "Description", type: "textarea", aiWrite: true },
    { id: "price", label: "Price (optional)", type: "text" },
  ],
});

export const BLOCK_TEAM = (label = "Team members"): FieldDef => ({
  id: "content.team",
  label,
  type: "repeater",
  max: 20,
  itemFields: [
    { id: "name", label: "Name", type: "text", required: true },
    { id: "role", label: "Role", type: "text" },
    { id: "bio", label: "Short bio", type: "textarea", aiWrite: true },
    { id: "credentials", label: "Credentials", type: "text" },
  ],
});

export const BLOCK_TESTIMONIALS: FieldDef = {
  id: "content.testimonials",
  label: "Testimonials",
  type: "repeater",
  max: 12,
  help: "Real reviews only — we never make these up.",
  itemFields: [
    { id: "quote", label: "Quote", type: "textarea", required: true },
    { id: "name", label: "Name", type: "text" },
    { id: "source", label: "Source (Google, Yelp…)", type: "text" },
    { id: "rating", label: "Rating (1–5)", type: "number", min: 1, max: 5 },
  ],
};

export const BLOCK_FAQS: FieldDef = {
  id: "content.faqs",
  label: "FAQs",
  type: "repeater",
  max: 15,
  help: "Leave answers empty and turn on \"Write it for me\" to let AI draft them.",
  itemFields: [
    { id: "question", label: "Question", type: "text", required: true },
    { id: "answer", label: "Answer", type: "textarea", aiWrite: true },
  ],
};

export const BLOCK_FAQ_SUGGEST: FieldDef = {
  id: "content.suggestFaqs",
  label: "Suggest common FAQs for my industry",
  type: "yesno",
};

export const STEP_EXTRAS: StepDef = {
  id: "extras",
  title: "Extras",
  weight: 0,
  fields: [
    {
      id: "extras.social",
      label: "Social links",
      type: "repeater",
      max: 8,
      itemFields: [
        { id: "platform", label: "Platform", type: "select", options: opt("Facebook", "Instagram", "LinkedIn", "X", "YouTube", "TikTok", "Google Business") },
        { id: "url", label: "URL", type: "url" },
      ],
    },
    { id: "extras.hasDomain", label: "Do you already have a domain?", type: "yesno" },
    { id: "extras.domain", label: "Domain name", type: "text", placeholder: "example.com", showIf: { field: "extras.hasDomain", equals: true } },
    { id: "extras.mapsUrl", label: "Google Maps link", type: "url" },
    { id: "extras.notes", label: "Anything else we should know?", type: "textarea" },
  ],
};
