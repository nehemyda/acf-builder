import type { IndustryProfile } from "./types";
import { BLOCK_FAQS, BLOCK_FAQ_SUGGEST, BLOCK_SERVICES, BLOCK_TEAM, BLOCK_TESTIMONIALS } from "./base";

const opt = (...labels: string[]) => labels.map((l) => ({ value: l.toLowerCase().replace(/[^a-z0-9]+/g, "_"), label: l }));

const COMMON_EXTRA_PAGES = [
  { slug: "faq", label: "FAQ", recommended: false },
  { slug: "careers", label: "Careers", recommended: false },
  { slug: "privacy", label: "Privacy Policy", recommended: false },
  { slug: "terms", label: "Terms", recommended: false },
];

export const DENTAL: IndustryProfile = {
  key: "dental",
  label: "Dental Clinic",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "about", label: "About", recommended: true },
    { slug: "services", label: "Services", recommended: true },
    { slug: "team", label: "Our Team", recommended: true },
    { slug: "contact", label: "Contact", recommended: true },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_SERVICES("Treatments & services"), BLOCK_TEAM("Dentists & staff"), BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    {
      id: "dental.services",
      label: "Services offered",
      type: "multiselect",
      required: true,
      options: opt("General", "Cleaning", "Whitening", "Implants", "Invisalign", "Crowns", "Root Canal", "Pediatric", "Emergency", "Cosmetic"),
    },
    { id: "dental.insurance", label: "Insurance accepted", type: "list", max: 30 },
    { id: "dental.newPatients", label: "Accepting new patients?", type: "yesno" },
    { id: "dental.emergency", label: "Emergency appointments?", type: "yesno" },
    { id: "dental.emergencyPhone", label: "Emergency phone", type: "phone", showIf: { field: "dental.emergency", equals: true } },
    { id: "dental.offer", label: "New-patient special offer", type: "text" },
    { id: "dental.forms", label: "Patient forms (PDF)", type: "uploads", accept: "application/pdf", max: 10 },
  ],
};

export const RESTAURANT: IndustryProfile = {
  key: "restaurant",
  label: "Restaurant",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "menu", label: "Menu", recommended: true },
    { slug: "about", label: "About", recommended: true },
    { slug: "gallery", label: "Gallery", recommended: true },
    { slug: "contact", label: "Contact & Location", recommended: true },
    { slug: "events", label: "Private Events", recommended: false },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_TEAM("Chefs & team"), BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    { id: "restaurant.cuisine", label: "Cuisine type", type: "text", required: true, placeholder: "e.g. Modern Italian" },
    { id: "restaurant.menuFile", label: "Menu file (PDF or image)", type: "upload", accept: "application/pdf,image/*", help: "Upload a file, add items below, or both." },
    {
      id: "restaurant.menuItems",
      label: "Menu items",
      type: "repeater",
      max: 80,
      itemFields: [
        { id: "category", label: "Category", type: "text", required: true },
        { id: "name", label: "Dish", type: "text", required: true },
        { id: "description", label: "Description", type: "text", aiWrite: true },
        { id: "price", label: "Price", type: "text" },
        { id: "tags", label: "Tags (vegan, GF, spicy…)", type: "text" },
      ],
    },
    { id: "restaurant.priceRange", label: "Price range", type: "select", options: opt("$", "$$", "$$$", "$$$$") },
    { id: "restaurant.reservationsUrl", label: "Reservations link", type: "url" },
    {
      id: "restaurant.delivery",
      label: "Delivery platforms",
      type: "repeater",
      max: 5,
      itemFields: [
        { id: "platform", label: "Platform", type: "text" },
        { id: "url", label: "URL", type: "url" },
      ],
    },
    { id: "restaurant.dietary", label: "Dietary options", type: "multiselect", options: opt("Vegetarian", "Vegan", "Gluten-free", "Halal", "Kosher", "Dairy-free") },
    { id: "restaurant.events", label: "Private events / catering?", type: "yesno" },
    { id: "restaurant.eventsDetails", label: "Events details", type: "textarea", showIf: { field: "restaurant.events", equals: true } },
  ],
};

export const LAW: IndustryProfile = {
  key: "law",
  label: "Law Firm",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "practice-areas", label: "Practice Areas", recommended: true },
    { slug: "attorneys", label: "Attorneys", recommended: true },
    { slug: "about", label: "About", recommended: true },
    { slug: "contact", label: "Contact", recommended: true },
    { slug: "results", label: "Case Results", recommended: false },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    {
      id: "law.practiceAreas",
      label: "Practice areas",
      type: "repeater",
      required: true,
      max: 20,
      itemFields: [
        { id: "name", label: "Practice area", type: "text", required: true },
        { id: "description", label: "Description", type: "textarea", aiWrite: true },
      ],
    },
    {
      id: "law.attorneys",
      label: "Attorneys",
      type: "repeater",
      required: true,
      max: 30,
      itemFields: [
        { id: "name", label: "Name", type: "text", required: true },
        { id: "title", label: "Title", type: "text" },
        { id: "bio", label: "Bio", type: "textarea", aiWrite: true },
        { id: "bar", label: "Bar admissions", type: "text" },
        { id: "education", label: "Education", type: "text" },
      ],
    },
    {
      id: "law.results",
      label: "Notable results (real only)",
      type: "repeater",
      max: 10,
      itemFields: [
        { id: "description", label: "Description", type: "text", required: true },
        { id: "amount", label: "Amount (optional)", type: "text" },
      ],
    },
    { id: "law.freeConsult", label: "Free consultation?", type: "yesno" },
    { id: "law.languages", label: "Languages spoken", type: "list", max: 10 },
    {
      id: "law.disclaimer",
      label: "Legal disclaimer",
      type: "textarea",
      help: "Leave empty to use our standard disclaimer template.",
    },
  ],
};

export const SPA: IndustryProfile = {
  key: "spa",
  label: "Spa & Wellness",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "treatments", label: "Treatments", recommended: true },
    { slug: "about", label: "About", recommended: true },
    { slug: "team", label: "Our Therapists", recommended: true },
    { slug: "contact", label: "Contact & Booking", recommended: true },
    { slug: "packages", label: "Packages & Gift Cards", recommended: false },
    { slug: "gallery", label: "Gallery", recommended: false },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_SERVICES("Treatments & prices"), BLOCK_TEAM("Therapists & staff"), BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    {
      id: "spa.categories",
      label: "Treatment types offered",
      type: "multiselect",
      required: true,
      options: opt("Massage", "Facials", "Body treatments", "Nails", "Waxing", "Hydrotherapy", "Couples", "Prenatal", "Wellness & yoga"),
    },
    {
      id: "spa.packages",
      label: "Packages & rituals",
      type: "repeater",
      max: 12,
      itemFields: [
        { id: "name", label: "Package", type: "text", required: true },
        { id: "includes", label: "What's included", type: "textarea", aiWrite: true },
        { id: "duration", label: "Duration", type: "text", placeholder: "e.g. 2 hours" },
        { id: "price", label: "Price", type: "text" },
      ],
    },
    { id: "spa.amenities", label: "Amenities", type: "list", max: 15, help: "e.g. Steam room, sauna, relaxation lounge, robes & slippers" },
    { id: "spa.giftCards", label: "Do you sell gift cards?", type: "yesno" },
    { id: "spa.giftCardUrl", label: "Gift card link", type: "url", showIf: { field: "spa.giftCards", equals: true } },
    { id: "spa.products", label: "Product brands you use", type: "list", max: 10 },
    { id: "spa.policies", label: "Arrival & cancellation policy", type: "textarea" },
  ],
};

export const TRADES: IndustryProfile = {
  key: "trades",
  label: "Home Services & Trades",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "services", label: "Services", recommended: true },
    { slug: "service-areas", label: "Service Areas", recommended: true },
    { slug: "about", label: "About", recommended: true },
    { slug: "contact", label: "Contact & Estimates", recommended: true },
    { slug: "projects", label: "Projects", recommended: false },
    { slug: "reviews", label: "Reviews", recommended: false },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_SERVICES("Services & starting prices"), BLOCK_TEAM("Owner & crew"), BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    {
      id: "trades.trade",
      label: "Main trade",
      type: "select",
      required: true,
      options: opt("Plumbing", "Electrical", "Heating & cooling (HVAC)", "Roofing", "Landscaping", "Cleaning", "Painting", "General contractor", "Pest control", "Handyman"),
    },
    { id: "trades.serviceAreas", label: "Towns & areas you serve", type: "list", max: 30 },
    { id: "trades.emergency", label: "24/7 emergency service?", type: "yesno" },
    { id: "trades.emergencyPhone", label: "Emergency phone", type: "phone", showIf: { field: "trades.emergency", equals: true } },
    { id: "trades.license", label: "Licence number(s)", type: "text" },
    { id: "trades.insured", label: "Fully insured?", type: "yesno" },
    { id: "trades.freeEstimates", label: "Free estimates?", type: "yesno" },
    { id: "trades.guarantee", label: "Guarantee / warranty", type: "textarea", help: "e.g. 2-year labour warranty on every repair" },
    { id: "trades.financing", label: "Financing options", type: "text" },
    { id: "trades.brands", label: "Brands you install or service", type: "list", max: 15 },
    { id: "trades.certifications", label: "Certifications & memberships", type: "list", max: 10 },
  ],
};

export const NONPROFIT: IndustryProfile = {
  key: "nonprofit",
  label: "Charity & Non-Profit",
  version: 1,
  pages: [
    { slug: "home", label: "Home", recommended: true },
    { slug: "programs", label: "Our Programs", recommended: true },
    { slug: "about", label: "About Us", recommended: true },
    { slug: "get-involved", label: "Get Involved", recommended: true },
    { slug: "donate", label: "Donate", recommended: true },
    { slug: "contact", label: "Contact", recommended: true },
    { slug: "team", label: "Our Team", recommended: false },
    { slug: "events", label: "Events", recommended: false },
    { slug: "gallery", label: "Gallery", recommended: false },
    ...COMMON_EXTRA_PAGES,
  ],
  pageContent: [BLOCK_SERVICES("Programs & causes"), BLOCK_TEAM("Team, board & key volunteers"), BLOCK_TESTIMONIALS, BLOCK_FAQS, BLOCK_FAQ_SUGGEST],
  questions: [
    {
      id: "nonprofit.cause",
      label: "Main cause",
      type: "select",
      required: true,
      options: opt("Children & education", "Hunger & food", "Health", "Housing & homelessness", "Animals", "Environment", "Community", "Disaster relief", "Arts & culture", "Faith-based"),
    },
    { id: "nonprofit.mission", label: "Mission statement", type: "textarea", required: true, help: "One or two sentences, in your own words." },
    { id: "nonprofit.registration", label: "Charity registration / tax status", type: "text", help: "e.g. 501(c)(3) EIN 12-3456789" },
    { id: "nonprofit.donateUrl", label: "Online donation link", type: "url", placeholder: "e.g. your Givebutter, PayPal Giving or Stripe page" },
    {
      id: "nonprofit.impact",
      label: "Impact numbers",
      type: "repeater",
      max: 6,
      help: "Only real, current figures.",
      itemFields: [
        { id: "value", label: "Number", type: "text", required: true, placeholder: "e.g. 12,400" },
        { id: "label", label: "What it counts", type: "text", required: true, placeholder: "e.g. meals served in 2025" },
      ],
    },
    { id: "nonprofit.fundsUse", label: "Where donations go", type: "textarea", help: "e.g. 86% programs, 9% operations, 5% fundraising" },
    { id: "nonprofit.volunteer", label: "Volunteer opportunities", type: "list", max: 10 },
    { id: "nonprofit.waysToGive", label: "Other ways to give", type: "list", max: 8, help: "e.g. monthly giving, food drives, corporate matching" },
    { id: "nonprofit.partners", label: "Partners & sponsors", type: "list", max: 15 },
    { id: "nonprofit.events", label: "Upcoming events", type: "list", max: 10, help: "Name, date and place" },
  ],
};

export const INDUSTRIES: Record<string, IndustryProfile> = {
  dental: DENTAL,
  restaurant: RESTAURANT,
  law: LAW,
  spa: SPA,
  trades: TRADES,
  nonprofit: NONPROFIT,
};
