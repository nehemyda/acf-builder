/**
 * Demo backup project (docs/07 "Fallbacks"): builds "Golden Fork Trattoria" — a
 * FICTIONAL restaurant — end to end through the real pipeline and stops at
 * "Ready for launch". Safe to re-run: skips if the project exists.
 *
 * Run (with pnpm infra:up, pnpm temporal and pnpm dev running): pnpm demo:seed [goldenfork|harborpine|emberoak|stillwater|northline|brightpath] [--auto-approve] [--name "<project name>"] [--speed fast|standard|best]
 * Takes ~8–12 minutes (AI design, WordPress build, QA).
 */
import { Client, Connection } from "@temporalio/client";
import { buildFormTemplate, computeCompleteness, type Answers } from "@acfb/industries";
import { projectWorkflowId, TASK_QUEUE, type ProjectStatus, type TransitionRequest } from "@acfb/shared";
import { approvals, clients, db, designs, eq, formSubmissions, memberships, organizations, pool, projects, user, writeAudit, and } from "@acfb/db";
import { createUserWithPassword } from "../src/lib/users";

const GOLDEN_FORK_CLIENT = { business: "Golden Fork Trattoria", contact: "Giulia Romano (demo)", email: "goldenfork@acfb.localhost", password: "Demo-Golden-2026", industry: "restaurant" };

const GOLDEN_FORK: Answers = {
  "business.name": "Golden Fork Trattoria",
  "business.industry": "restaurant",
  "business.tagline": { value: "Handmade pasta, wood-fired evenings", aiWrite: false },
  "business.about": {
    value:
      "A family-run Italian trattoria in East Austin since 2016. Fresh pasta is rolled every morning, sauces simmer all day, and our wood-fired oven runs from lunch to late. We cook the food Nonna Rosa taught us — simple, seasonal and generous.",
    aiWrite: false,
  },
  "business.founded": 2016,
  "business.phone": "(512) 555-0188",
  "business.email": "ciao@goldenfork.test",
  "business.address": "1120 E 6th St\nAustin, TX 78702",
  "business.hours": {
    mon: { closed: true },
    tue: { open: "11:30", close: "22:00" },
    wed: { open: "11:30", close: "22:00" },
    thu: { open: "11:30", close: "22:00" },
    fri: { open: "11:30", close: "23:00" },
    sat: { open: "11:30", close: "23:00" },
    sun: { open: "11:30", close: "21:00" },
  },
  "business.serviceArea": "East Austin",
  "brand.colors": ["#9c3d1f", "#e9b872"],
  "brand.style": ["warm", "classic"],
  "goals.main": "bookings",
  "goals.bookingUrl": "https://www.opentable.com/",
  "goals.audience": { value: "Couples, families and friends in Austin looking for a relaxed, authentic Italian dinner.", aiWrite: false },
  "goals.usps": ["Fresh pasta made every morning", "Wood-fired oven", "Family recipes since 2016", "Private dining room for 24"],
  "pages.selected": ["home", "menu", "about", "gallery", "contact"],
  "content.team": [
    { name: "Marco Romano", role: "Head chef & co-owner", bio: "Trained in Bologna, Marco has run our kitchen since day one." },
    { name: "Giulia Romano", role: "Co-owner & host", bio: "Giulia runs the dining room and the wine list." },
  ],
  "content.testimonials": [
    { quote: "The best cacio e pepe I've had outside Rome. We come back every month.", name: "Sarah K.", source: "Google", rating: 5 },
    { quote: "Warm service, generous plates and a lovely patio. Book ahead on Fridays!", name: "Daniel M.", source: "Yelp", rating: 5 },
    { quote: "Perfect for our anniversary dinner — the tiramisu is a must.", name: "Priya & Tom", source: "Google", rating: 5 },
  ],
  "content.faqs": [
    { question: "Do you take reservations?", answer: "Yes — book online or call us. Walk-ins are welcome when tables are free." },
    { question: "Do you have vegetarian and gluten-free options?", answer: "Yes. Several pastas and pizzas are vegetarian, and we offer gluten-free pasta." },
  ],
  "restaurant.cuisine": "Italian trattoria",
  "restaurant.priceRange": "$$",
  "restaurant.reservationsUrl": "https://www.opentable.com/",
  "restaurant.dietary": ["vegetarian", "gluten_free"],
  "restaurant.events": true,
  "restaurant.eventsDetails": "Private dining room for up to 24 guests — birthdays, rehearsal dinners and team events.",
  "restaurant.menuItems": [
    { category: "Antipasti", name: "Burrata", description: "Heirloom tomatoes, basil, olive oil", price: "$16", tags: "vegetarian" },
    { category: "Antipasti", name: "Arancini", description: "Saffron risotto, mozzarella, marinara", price: "$12", tags: "vegetarian" },
    { category: "Pasta", name: "Cacio e pepe", description: "Tonnarelli, pecorino, black pepper", price: "$21", tags: "vegetarian" },
    { category: "Pasta", name: "Tagliatelle al ragù", description: "Slow-cooked beef and pork ragù", price: "$24" },
    { category: "Pasta", name: "Pappardelle ai funghi", description: "Wild mushrooms, thyme, parmesan", price: "$23", tags: "vegetarian" },
    { category: "Wood-fired pizza", name: "Margherita", description: "San Marzano tomato, fior di latte, basil", price: "$17", tags: "vegetarian" },
    { category: "Wood-fired pizza", name: "Diavola", description: "Spicy salami, chili honey, mozzarella", price: "$20", tags: "spicy" },
    { category: "Dolci", name: "Tiramisu", description: "Espresso, mascarpone, cocoa", price: "$10", tags: "vegetarian" },
  ],
  "extras.social": [{ platform: "instagram", url: "https://instagram.com/" }],
};

/** A second FICTIONAL client in another industry (Design Engine v2 variety test). */
const HARBOR_PINE_CLIENT = { business: "Harbor & Pine Legal", contact: "Elena Marsh (demo)", email: "harborpine@acfb.localhost", password: "Demo-Harbor-2026", industry: "law" };

const HARBOR_PINE: Answers = {
  "business.name": "Harbor & Pine Legal",
  "business.industry": "law",
  "business.tagline": { value: "", aiWrite: true },
  "business.about": {
    value:
      "A small Portland, Maine law practice founded in 2009 by two attorneys who grew up on the waterfront. We handle family law and estate planning for working families, fishermen and small-business owners. Plain answers, flat-fee options, and evening appointments for people who can't leave work.",
    aiWrite: false,
  },
  "business.founded": 2009,
  "business.phone": "(207) 555-0142",
  "business.email": "office@harborpine.test",
  "business.address": "48 Commercial St, Suite 3\nPortland, ME 04101",
  "business.hours": {
    mon: { open: "09:00", close: "19:00" },
    tue: { open: "09:00", close: "19:00" },
    wed: { open: "09:00", close: "19:00" },
    thu: { open: "09:00", close: "19:00" },
    fri: { open: "09:00", close: "16:00" },
    sat: { closed: true },
    sun: { closed: true },
  },
  "business.serviceArea": "Greater Portland & the islands",
  "brand.colors": ["#1f4e5a"],
  "brand.style": ["classic", "minimal"],
  "goals.main": "contact_form_leads",
  "goals.audience": { value: "Families and small-business owners in Greater Portland facing a divorce, custody question or planning a will.", aiWrite: false },
  "goals.usps": ["Flat-fee options for wills and uncontested divorces", "Evening appointments until 7pm", "Two attorneys, one direct phone line", "Serving Portland since 2009"],
  "pages.selected": ["home", "practice-areas", "attorneys", "about", "contact"],
  "content.testimonials": [
    { quote: "Elena explained every step of our custody agreement in plain English. I never felt rushed.", name: "M. Doucette", source: "Google", rating: 5 },
    { quote: "Flat fee, clear timeline, done in three weeks. Exactly what our family needed for our wills.", name: "R. & J. Pelletier", source: "Google", rating: 5 },
  ],
  "content.faqs": [
    { question: "Do you offer a free first consultation?", answer: "Yes — a free 30-minute consultation by phone or in our office." },
    { question: "Which flat-fee services do you offer?", answer: "Simple wills, powers of attorney and uncontested divorces. We quote the fee before we start." },
    { question: "Can I meet after work?", answer: "Yes. We hold appointments until 7pm Monday to Thursday." },
  ],
  "law.practiceAreas": [
    { name: "Family law", description: { value: "", aiWrite: true } },
    { name: "Divorce & separation", description: { value: "", aiWrite: true } },
    { name: "Child custody", description: { value: "", aiWrite: true } },
    { name: "Wills & estate planning", description: { value: "", aiWrite: true } },
  ],
  "law.attorneys": [
    { name: "Elena Marsh", title: "Founding attorney", bar: "Maine, 2008", education: "University of Maine School of Law" },
    { name: "David Okafor", title: "Attorney", bar: "Maine, 2014; Massachusetts, 2015", education: "Boston University School of Law" },
  ],
  "law.freeConsult": true,
  "law.languages": ["English", "French"],
};

/** A third FICTIONAL client: a specialty coffee roastery & café (bold, modern — far from the law firm). */
const EMBER_OAK_CLIENT = { business: "Ember & Oak Coffee Roasters", contact: "Noa Fischer (demo)", email: "emberoak@acfb.localhost", password: "Demo-Ember-2026", industry: "restaurant" };

const EMBER_OAK: Answers = {
  "business.name": "Ember & Oak Coffee Roasters",
  "business.industry": "restaurant",
  "business.tagline": { value: "", aiWrite: true },
  "business.about": {
    value:
      "A small-batch coffee roastery and café in Denver's RiNo district, opened in 2019 in a converted brick garage. We roast twice a week on a 15 kg drum roaster in full view of the bar, buy green coffee directly from four farms, and serve espresso, slow pour-overs and fresh pastries from a neighbourhood bakery. Saturday mornings we run free cupping sessions.",
    aiWrite: false,
  },
  "business.founded": 2019,
  "business.phone": "(303) 555-0167",
  "business.email": "hello@emberoak.test",
  "business.address": "2735 Larimer St\nDenver, CO 80205",
  "business.hours": {
    mon: { open: "07:00", close: "16:00" },
    tue: { open: "07:00", close: "16:00" },
    wed: { open: "07:00", close: "16:00" },
    thu: { open: "07:00", close: "16:00" },
    fri: { open: "07:00", close: "17:00" },
    sat: { open: "08:00", close: "17:00" },
    sun: { open: "08:00", close: "14:00" },
  },
  "business.serviceArea": "RiNo, Denver",
  "brand.colors": ["#c2410c", "#1c1917"],
  "brand.style": ["modern", "bold", "natural"],
  "goals.main": "visit_location",
  "goals.audience": { value: "Coffee lovers, remote workers and neighbours in RiNo who care where their beans come from.", aiWrite: false },
  "goals.usps": ["Roasted on site twice a week", "Direct trade with four farms", "Free Saturday cupping sessions", "Fresh pastries from a local bakery"],
  "pages.selected": ["home", "menu", "about", "gallery", "contact"],
  "content.team": [
    { name: "Noa Fischer", role: "Founder & head roaster", bio: "Noa roasts every batch and visits our partner farms each harvest." },
    { name: "Mateo Ruiz", role: "Café manager", bio: "Mateo runs the bar and trains every barista." },
  ],
  "content.testimonials": [
    { quote: "The Ethiopian pour-over is the best cup in Denver. You can smell the roaster from the street.", name: "Alicia P.", source: "Google", rating: 5 },
    { quote: "Great place to work for a morning — fast wifi, friendly baristas, perfect flat white.", name: "Ben T.", source: "Yelp", rating: 5 },
  ],
  "content.faqs": [
    { question: "Can I buy beans to take home?", answer: "Yes — every coffee we serve is for sale in 250 g and 1 kg bags, roasted that week." },
    { question: "Do you have oat milk?", answer: "Yes, oat and almond milk at no extra charge." },
    { question: "When is the free cupping?", answer: "Saturdays at 10am. No booking needed." },
  ],
  "restaurant.cuisine": "Specialty coffee & pastries",
  "restaurant.priceRange": "$",
  "restaurant.dietary": ["vegan", "dairy_free"],
  "restaurant.events": true,
  "restaurant.eventsDetails": "The café can be booked after hours for up to 30 guests — team mornings, latte-art classes and launches.",
  "restaurant.menuItems": [
    { category: "Espresso", name: "Espresso", description: "House blend, chocolate and stone fruit", price: "$3.50" },
    { category: "Espresso", name: "Flat white", description: "Double ristretto, silky milk", price: "$4.75" },
    { category: "Espresso", name: "Cortado", description: "Equal parts espresso and milk", price: "$4.25" },
    { category: "Slow bar", name: "Pour-over", description: "Single origin of the week, V60", price: "$6" },
    { category: "Slow bar", name: "Cold brew", description: "Steeped 18 hours, served on ice", price: "$5" },
    { category: "Pastries", name: "Cardamom bun", description: "Baked this morning nearby", price: "$4.50", tags: "vegetarian" },
    { category: "Pastries", name: "Almond croissant", description: "Twice-baked, toasted almonds", price: "$5", tags: "vegetarian" },
    { category: "Beans to go", name: "Huila, Colombia", description: "250 g — red apple, panela, cocoa", price: "$19" },
  ],
  "extras.social": [{ platform: "instagram", url: "https://instagram.com/" }],
};

const STILLWATER_CLIENT = { business: "Stillwater Day Spa", contact: "Maya Okafor (demo)", email: "stillwater@acfb.localhost", password: "Demo-Stillwater-2026", industry: "spa" };

const STILLWATER: Answers = {
  "business.name": "Stillwater Day Spa",
  "business.industry": "spa",
  "business.tagline": { value: "Slow hours by the river", aiWrite: false },
  "business.about": {
    value:
      "A small day spa in a restored 1920s mill house on the French Broad River. Since 2014 our therapists have offered unhurried massage, facials and hydrotherapy using local herbs and clean products. No rush, no upselling — just time to rest.",
    aiWrite: false,
  },
  "business.founded": 2014,
  "business.phone": "(828) 555-0142",
  "business.email": "rest@stillwaterspa.test",
  "business.address": "48 Riverside Dr\nAsheville, NC 28801",
  "business.hours": {
    mon: { closed: true },
    tue: { open: "10:00", close: "19:00" },
    wed: { open: "10:00", close: "19:00" },
    thu: { open: "10:00", close: "20:00" },
    fri: { open: "10:00", close: "20:00" },
    sat: { open: "09:00", close: "18:00" },
    sun: { open: "10:00", close: "16:00" },
  },
  "business.serviceArea": "Asheville & the River Arts District",
  "brand.colors": ["#3f5b4f", "#d9c8b4"],
  "brand.style": ["natural", "minimal", "warm"],
  "goals.main": "bookings",
  "goals.bookingUrl": "https://www.vagaro.com/",
  "goals.audience": { value: "Locals and visitors to Asheville who want a quiet, unpretentious spa day — couples, new parents, people recovering from busy weeks.", aiWrite: false },
  "goals.usps": ["Riverside hydrotherapy garden", "Local herbal blends", "90-minute minimum rituals — never rushed", "Licensed therapists only"],
  "pages.selected": ["home", "treatments", "about", "team", "contact", "packages"],
  "content.services": [
    { name: "Riverstone massage", description: "Warm basalt stones and slow, deep pressure for tight shoulders and backs. 60 or 90 minutes.", price: "$120 / $165" },
    { name: "Deep tissue massage", description: "Focused work on chronic tension, with arnica balm. 60 or 90 minutes.", price: "$125 / $170" },
    { name: "Prenatal massage", description: "Side-lying, fully supported, for the second and third trimester. 60 minutes.", price: "$120" },
    { name: "Mountain herb facial", description: "Steam with local lavender and calendula, gentle exfoliation and a clay mask. 60 minutes.", price: "$135" },
    { name: "Hydrotherapy circuit", description: "Cedar sauna, cold plunge and riverside soaking tub. Two hours, robes included.", price: "$65" },
    { name: "Couples suite", description: "Side-by-side massage in our river-view room, with tea after. 90 minutes.", price: "$330 for two" },
  ],
  "content.team": [
    { name: "Maya Okafor", role: "Founder & lead therapist", bio: "Licensed massage therapist since 2009, trained in Swedish, deep tissue and prenatal massage.", credentials: "LMBT #4821" },
    { name: "Hannah Lee", role: "Esthetician", bio: "Hannah designs our facials around local herbs and sensitive skin.", credentials: "Licensed esthetician" },
    { name: "Jonah Reyes", role: "Massage therapist", bio: "Jonah specialises in deep tissue and sports recovery.", credentials: "LMBT #6103" },
  ],
  "content.testimonials": [
    { quote: "The hydrotherapy garden by the river is the calmest two hours I've had all year.", name: "Rachel D.", source: "Google", rating: 5 },
    { quote: "Maya's prenatal massage was the only time I slept through the night in my third trimester.", name: "Lauren P.", source: "Google", rating: 5 },
    { quote: "No upselling, no rushing out the door. Just a really good massage and tea on the porch.", name: "Chris & Ana", source: "Yelp", rating: 5 },
  ],
  "content.faqs": [
    { question: "When should I arrive?", answer: "Please arrive 15 minutes early to change and settle in. Late arrivals may have a shorter treatment." },
    { question: "What is your cancellation policy?", answer: "Cancel or reschedule at least 24 hours ahead at no charge. Later cancellations are charged 50%." },
    { question: "Do you offer gift cards?", answer: "Yes — buy them online or at the front desk, for any amount or treatment." },
  ],
  "spa.categories": ["massage", "facials", "hydrotherapy", "couples", "prenatal"],
  "spa.packages": [
    { name: "River Day", includes: "Hydrotherapy circuit, 60-minute Riverstone massage and a herbal facial, with lunch on the porch.", duration: "5 hours", price: "$310" },
    { name: "New Parent Reset", includes: "90-minute massage, hydrotherapy circuit and a nap in the quiet room.", duration: "3.5 hours", price: "$215" },
  ],
  "spa.amenities": ["Cedar sauna", "Cold plunge", "Riverside soaking tub", "Quiet room", "Robes & slippers", "Herbal tea bar"],
  "spa.giftCards": true,
  "spa.giftCardUrl": "https://www.vagaro.com/",
  "spa.products": ["Local herbal blends", "Fragrance-free oils on request"],
  "spa.policies": "Arrive 15 minutes early. Cancel at least 24 hours ahead; later cancellations are charged 50%. Guests must be 16 or older.",
  "extras.social": [{ platform: "instagram", url: "https://instagram.com/" }],
};

const NORTHLINE_CLIENT = { business: "Northline Plumbing & Heating", contact: "Dev Patel (demo)", email: "northline@acfb.localhost", password: "Demo-Northline-2026", industry: "trades" };

const NORTHLINE: Answers = {
  "business.name": "Northline Plumbing & Heating",
  "business.industry": "trades",
  "business.tagline": { value: "On time, upfront prices, clean floors", aiWrite: false },
  "business.about": {
    value:
      "A family plumbing and heating company in Columbus, Ohio, started in 2008 by master plumber Dev Patel with one van. Today eight licensed technicians handle repairs, water heaters, furnaces and remodels across central Ohio. We quote before we start, wear shoe covers in every home and answer the phone 24/7.",
    aiWrite: false,
  },
  "business.founded": 2008,
  "business.phone": "(614) 555-0190",
  "business.email": "office@northlineplumbing.test",
  "business.address": "2210 Cleveland Ave\nColumbus, OH 43211",
  "business.hours": {
    mon: { open: "07:00", close: "18:00" },
    tue: { open: "07:00", close: "18:00" },
    wed: { open: "07:00", close: "18:00" },
    thu: { open: "07:00", close: "18:00" },
    fri: { open: "07:00", close: "18:00" },
    sat: { open: "08:00", close: "14:00" },
    sun: { closed: true },
  },
  "business.serviceArea": "Columbus & central Ohio",
  "brand.colors": ["#1f4e79", "#f2a900"],
  "brand.style": ["bold", "modern"],
  "goals.main": "phone_calls",
  "goals.audience": { value: "Homeowners and small landlords in Columbus suburbs with a leak, no hot water or an old furnace — often stressed and needing someone reliable today.", aiWrite: false },
  "goals.usps": ["Upfront flat-rate quotes before work starts", "24/7 emergency line answered by a person", "2-year labour warranty", "Shoe covers and clean-up on every job"],
  "pages.selected": ["home", "services", "service-areas", "about", "contact", "reviews"],
  "content.services": [
    { name: "Emergency plumbing", description: "Burst pipes, major leaks and backed-up sewers, any hour. Average arrival under 90 minutes in Columbus.", price: "From $149 call-out" },
    { name: "Water heater repair & replacement", description: "Tank and tankless units, same-day replacement on common sizes.", price: "Replacement from $1,450" },
    { name: "Drain cleaning", description: "Kitchen, bath and main lines cleared with cable or hydro-jetting; camera inspection on request.", price: "From $189" },
    { name: "Furnace repair & tune-ups", description: "All major brands repaired; 21-point tune-up before winter.", price: "Tune-up $119" },
    { name: "Leak detection", description: "Acoustic and thermal leak detection with minimal wall opening.", price: "From $249" },
    { name: "Bathroom & kitchen plumbing", description: "Fixture swaps, re-pipes and remodel rough-ins, coordinated with your contractor.", price: "Quoted per job" },
  ],
  "content.team": [
    { name: "Dev Patel", role: "Owner & master plumber", bio: "Licensed master plumber since 2006, started Northline with one van in 2008.", credentials: "Ohio Master Plumber" },
    { name: "Carla Nguyen", role: "Lead HVAC technician", bio: "Carla runs our heating team and trains every new technician.", credentials: "NATE certified" },
  ],
  "content.testimonials": [
    { quote: "Water heater died on a Sunday night. Dev's tech was here by 9 a.m. Monday with a new one and the price matched the quote exactly.", name: "Megan R., Westerville", source: "Google", rating: 5 },
    { quote: "They put shoe covers on without being asked and left the basement cleaner than they found it.", name: "Tom A., Clintonville", source: "Google", rating: 5 },
    { quote: "Fixed a leak two other companies couldn't find, with one small hole in the drywall.", name: "Priya S., Dublin", source: "Yelp", rating: 5 },
    { quote: "Honest about what didn't need replacing. That's why we call them for everything now.", name: "Gary L., Gahanna", source: "Google", rating: 5 },
  ],
  "content.faqs": [
    { question: "Do you charge for estimates?", answer: "Estimates for planned work are free. Emergency call-outs have a $149 fee that is credited toward the repair." },
    { question: "Are you licensed and insured?", answer: "Yes. Ohio master plumber licence PL.48210, and we carry $2M liability insurance." },
    { question: "How fast can you come?", answer: "Most emergency calls in Columbus are reached within 90 minutes; planned work is usually scheduled within two days." },
  ],
  "trades.trade": "plumbing",
  "trades.serviceAreas": ["Columbus", "Westerville", "Dublin", "Worthington", "Gahanna", "Hilliard", "Upper Arlington", "Clintonville", "Grandview Heights", "Reynoldsburg"],
  "trades.emergency": true,
  "trades.emergencyPhone": "(614) 555-0199",
  "trades.license": "Ohio Master Plumber PL.48210",
  "trades.insured": true,
  "trades.freeEstimates": true,
  "trades.guarantee": "2-year labour warranty on every repair and installation; manufacturer warranties registered for you.",
  "trades.financing": "0% financing for 12 months on water heaters and furnaces (approved credit)",
  "trades.brands": ["Rheem", "Bradford White", "Navien", "Carrier", "Moen", "Kohler"],
  "trades.certifications": ["NATE certified technicians", "BBB A+ rating", "Ohio Plumbing Contractors Association member"],
  "extras.social": [{ platform: "facebook", url: "https://facebook.com/" }, { platform: "google", url: "https://google.com/" }],
};

const BRIGHTPATH_CLIENT = { business: "Brightpath Community Fund", contact: "Amara Lewis (demo)", email: "brightpath@acfb.localhost", password: "Demo-Brightpath-2026", industry: "nonprofit" };

const BRIGHTPATH: Answers = {
  "business.name": "Brightpath Community Fund",
  "business.industry": "nonprofit",
  "business.tagline": { value: "Every child fed, every child learning", aiWrite: false },
  "business.about": {
    value:
      "A volunteer-powered charity in Milwaukee, Wisconsin, founded in 2014 by retired teacher Amara Lewis after she saw students arriving at school hungry. We run weekend meal packs, after-school tutoring and a summer reading camp for children in the city's north side, working with 11 partner schools.",
    aiWrite: false,
  },
  "business.founded": 2014,
  "business.phone": "(414) 555-0142",
  "business.email": "hello@brightpathfund.test",
  "business.address": "1830 W Center St\nMilwaukee, WI 53206",
  "business.hours": {
    mon: { open: "09:00", close: "17:00" },
    tue: { open: "09:00", close: "17:00" },
    wed: { open: "09:00", close: "17:00" },
    thu: { open: "09:00", close: "17:00" },
    fri: { open: "09:00", close: "15:00" },
    sat: { open: "10:00", close: "13:00" },
    sun: { closed: true },
  },
  "business.serviceArea": "Milwaukee's north side",
  "brand.colors": ["#0f6b5c", "#e8833a"],
  "brand.style": ["warm", "modern"],
  "goals.main": "donations",
  "goals.audience": { value: "Local families and individuals who want to help children in their own city, plus businesses looking for a community partner and people looking to volunteer a few hours a month.", aiWrite: false },
  "goals.usps": ["100% volunteer-run programs", "86 cents of every dollar goes straight to programs", "Works inside 11 partner schools", "Local since 2014"],
  "pages.selected": ["home", "programs", "about", "get-involved", "donate", "contact"],
  "content.services": [
    { name: "Weekend Meal Packs", description: "Every Friday, children at partner schools take home a pack with six meals and snacks for the weekend." },
    { name: "After-School Tutoring", description: "Volunteer tutors help students in grades 2–8 with reading and maths, Monday to Thursday." },
    { name: "Summer Reading Camp", description: "A free four-week camp each July with daily reading, lunch and a book every child keeps." },
    { name: "Back-to-School Drive", description: "Backpacks filled with supplies for every child in our programs each August." },
  ],
  "content.team": [
    { name: "Amara Lewis", role: "Founder & director", bio: "Taught third grade in Milwaukee for 28 years before starting Brightpath in 2014." },
    { name: "Jonah Reyes", role: "Volunteer coordinator", bio: "Jonah matches more than 200 volunteers with tutoring and packing shifts." },
  ],
  "content.testimonials": [
    { quote: "My son used to dread Mondays because the weekend was hard. Now he comes home on Friday with his pack and a book.", name: "Parent, Franklin Pierce School", source: "Family", rating: 5 },
    { quote: "Two hours of tutoring on Tuesday is the best part of my week. You see a kid go from guessing to reading.", name: "Dana K., volunteer tutor", source: "Volunteer", rating: 5 },
    { quote: "Brightpath shows up every single Friday. Our attendance on Mondays has gone up since the meal packs started.", name: "Principal, partner school", source: "Partner", rating: 5 },
  ],
  "content.faqs": [
    { question: "Is my donation tax-deductible?", answer: "Yes. Brightpath is a 501(c)(3) charity, EIN 39-1234567, and we email a receipt for every gift." },
    { question: "Can I volunteer if I've never tutored?", answer: "Yes. Every tutor gets a two-hour training and a lead tutor in the room." },
    { question: "Can my company sponsor a program?", answer: "Yes. Businesses sponsor packing nights, the summer camp or the backpack drive; email us to talk." },
  ],
  "nonprofit.cause": "children_education",
  "nonprofit.mission": "Make sure every child on Milwaukee's north side has enough to eat and the help they need to learn.",
  "nonprofit.registration": "501(c)(3) charity, EIN 39-1234567",
  "nonprofit.donateUrl": "https://brightpathfund.test/give",
  "nonprofit.impact": [
    { value: "48,000", label: "weekend meals packed in 2025" },
    { value: "620", label: "children reached each school year" },
    { value: "210", label: "active volunteers" },
    { value: "11", label: "partner schools" },
  ],
  "nonprofit.fundsUse": "86% programs, 9% operations, 5% fundraising (2025 audited accounts).",
  "nonprofit.volunteer": ["Friday meal packing (2 hours)", "After-school reading or maths tutor", "Summer camp helper", "Event and drive volunteers"],
  "nonprofit.waysToGive": ["Monthly giving", "Sponsor a child's weekend meals ($25/month)", "Food and book drives", "Corporate matching"],
  "nonprofit.partners": ["Milwaukee Public Schools", "Feeding America Eastern Wisconsin", "Northside Library", "Lakeview Credit Union"],
  "nonprofit.events": ["Pack-a-thon — 14 March 2027, Center St warehouse", "Spring Read-In — 25 April 2027, Northside Library"],
  "extras.social": [{ platform: "facebook", url: "https://facebook.com/" }, { platform: "instagram", url: "https://instagram.com/" }],
};

const CLIENTS = {
  goldenfork: { client: GOLDEN_FORK_CLIENT, answers: GOLDEN_FORK },
  harborpine: { client: HARBOR_PINE_CLIENT, answers: HARBOR_PINE },
  emberoak: { client: EMBER_OAK_CLIENT, answers: EMBER_OAK },
  stillwater: { client: STILLWATER_CLIENT, answers: STILLWATER },
  northline: { client: NORTHLINE_CLIENT, answers: NORTHLINE },
  brightpath: { client: BRIGHTPATH_CLIENT, answers: BRIGHTPATH },
} as const;
/*
 * Flags:
 *   --auto-approve   approve the design on behalf of the Admin AND the client and build WordPress
 *                    (old behaviour; for unattended demos). Without it the run stops at internal
 *                    review, like a real project: review it in the admin, send it to the client or
 *                    share a review link.
 *   --name "<name>"  create a separate project under this name (e.g. a test copy).
 *   --speed <s>      design speed for a new project: fast | standard | best (default: agency setting).
 *   --clone <url>    "Keep my current website design": rebuild that site's look with new content
 *                    (no design review; WordPress is built straight after the design).
 */
const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
const AUTO_APPROVE = flag("--auto-approve");
const which = (args.find((a) => !a.startsWith("--") && !["--name", "--clone", "--speed"].includes(args[args.indexOf(a) - 1] ?? "")) ?? "goldenfork") as keyof typeof CLIENTS;
if (!(which in CLIENTS)) throw new Error(`Unknown demo client "${which}" (${Object.keys(CLIENTS).join(", ")})`);
const PROJECT_NAME = opt("--name") ?? CLIENTS[which].client.business;
const SPEED = opt("--speed") ?? null;
if (SPEED && !["fast", "standard", "best"].includes(SPEED)) throw new Error(`--speed must be fast, standard or best (got ${SPEED})`);
const CLIENT = CLIENTS[which].client;
const CLONE_URL = opt("--clone");
const ANSWERS: Answers = CLONE_URL ? { ...CLIENTS[which].answers, "site.mode": "clone", "site.cloneUrl": CLONE_URL } : CLIENTS[which].answers;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`);

async function main() {
  const org = await db.query.organizations.findFirst({ where: eq(organizations.slug, "company-agency") });
  if (!org) throw new Error("Run pnpm db:seed first");
  const admin = await db.query.user.findFirst({ where: eq(user.email, "admin@acfb.localhost") });
  if (!admin) throw new Error("Seed admin missing");
  const adminReq = (to: ProjectStatus, reason?: string): TransitionRequest => ({ to, actorType: "user", actorId: admin.id, actorRole: "admin", reason });

  // Client + login
  let client = await db.query.clients.findFirst({ where: and(eq(clients.organizationId, org.id), eq(clients.businessName, CLIENT.business)) });
  if (!client) {
    [client] = await db.insert(clients).values({ organizationId: org.id, businessName: CLIENT.business, contactName: CLIENT.contact, contactEmail: CLIENT.email }).returning();
  }
  let clientUser = await db.query.user.findFirst({ where: eq(user.email, CLIENT.email) });
  if (!clientUser) {
    await createUserWithPassword(db, { name: CLIENT.contact, email: CLIENT.email, password: CLIENT.password, organizationId: org.id, role: "client", clientId: client!.id });
    clientUser = await db.query.user.findFirst({ where: eq(user.email, CLIENT.email) });
  }
  void memberships;

  // Project + submitted form (version 1) — or resume an existing one.
  let p = await db.query.projects.findFirst({ where: and(eq(projects.organizationId, org.id), eq(projects.name, PROJECT_NAME)) });
  const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233" });
  const temporal = new Client({ connection });
  if (!p) {
    const template = buildFormTemplate(CLIENT.industry);
    const { score, missingRequired } = computeCompleteness(template, ANSWERS);
    if (missingRequired.length) throw new Error(`Demo answers miss required fields: ${missingRequired.map((m) => m.fieldId).join(", ")}`);
    // One website per client: a second demo website for the same business is a new client (new order).
    if (await db.query.projects.findFirst({ columns: { id: true }, where: eq(projects.clientId, client!.id) })) {
      [client] = await db.insert(clients).values({ organizationId: org.id, businessName: CLIENT.business, contactName: CLIENT.contact, contactEmail: CLIENT.email }).returning();
    }
    [p] = await db.insert(projects).values({ organizationId: org.id, clientId: client!.id, name: PROJECT_NAME, industry: CLIENT.industry, status: "draft", designSpeed: SPEED }).returning();
    await db.insert(formSubmissions).values({ projectId: p!.id, version: 0, templateVersion: template.version, data: ANSWERS, completeness: score, isDraft: true });
    await db.insert(formSubmissions).values({ projectId: p!.id, version: 1, templateVersion: template.version, data: ANSWERS, completeness: score, isDraft: false, submittedBy: clientUser!.id, submittedAt: new Date() });
    await writeAudit(db, { organizationId: org.id, actorType: "system", actorId: null, action: "project.created", entityType: "project", entityId: p!.id, after: { name: PROJECT_NAME }, meta: { source: "demo-seed" } });
    await temporal.workflow.start("projectWorkflow", { taskQueue: TASK_QUEUE, workflowId: projectWorkflowId(p!.id), args: [{ projectId: p!.id }] });
    log(`Created project ${p!.id} (form ${score}% complete)`);
  } else {
    log(`Resuming "${PROJECT_NAME}" (status: ${p.status})`);
  }
  const projectId = p!.id;
  const handle = temporal.workflow.getHandle(projectWorkflowId(projectId));
  // The DB status can change a moment before the workflow's own state does (the status is written by an
  // activity): an update sent in that gap is rejected by the validator, so retry a few times.
  const move = async (req: TransitionRequest) => {
    for (let i = 0; ; i++) {
      try {
        return await handle.executeUpdate("transition", { args: [req] });
      } catch (e) {
        if (i >= 4) throw e;
        await sleep(2000);
      }
    }
  };
  const status = async () => (await db.query.projects.findFirst({ where: eq(projects.id, projectId) }))!.status;

  /** Does the next human step for the current status; waits while the system works. */
  const deadline = Date.now() + 30 * 60_000;
  let last = "";
  for (;;) {
    if (Date.now() > deadline) throw new Error("Timed out after 30 minutes — re-run pnpm demo:seed to continue");
    const s = await status();
    if (s !== last) log(`  status: ${s}`);
    last = s;
    if (s === "ready_for_launch" || s === "launching" || s === "live") break;
    if (!AUTO_APPROVE && ["design_internal_review", "design_client_review", "design_revision"].includes(s)) {
      log(`Design ready for review — stopping here (pass --auto-approve to approve and build automatically).`);
      log(`  Review it: http://localhost:3000/preview/${projectId}`);
      break;
    }
    if (["design_failed", "build_failed", "qa_failed", "rejected", "cancelled", "on_hold"].includes(s)) {
      throw new Error(`Stopped at "${s}" — open the project in the admin, fix or retry, then re-run pnpm demo:seed`);
    }
    if (s === "draft" || s === "changes_requested") await move({ to: "submitted", actorType: "user", actorId: clientUser!.id, actorRole: "client" });
    else if (s === "submitted") await move(adminReq("in_review"));
    else if (s === "in_review") {
      await db.insert(approvals).values({ projectId, kind: "cc_form", decision: "approved", byUserId: admin.id, note: "Demo seed" });
      await move(adminReq("approved"));
      log("CC form approved → AI design (2–10 min)…");
    } else if (s === "design_internal_review") await move(adminReq("design_client_review"));
    else if (s === "design_client_review") {
      const fresh = await db.query.projects.findFirst({ where: eq(projects.id, projectId) });
      const d = await db.query.designs.findFirst({ where: eq(designs.id, fresh!.currentDesignId!) });
      for (const pg of d!.spec!.pages) {
        await db.insert(approvals).values({ projectId, kind: "design_page", targetId: d!.id, pageSlug: pg.slug, decision: "approved", byUserId: clientUser!.id, note: "Demo seed" });
      }
      await db.insert(approvals).values({ projectId, kind: "design_full", targetId: d!.id, decision: "approved", byUserId: clientUser!.id, note: `Design v${d!.version} approved (demo seed)` });
      await move({ to: "design_approved", actorType: "user", actorId: clientUser!.id, actorRole: "client", meta: { designId: d!.id, version: d!.version } });
      log("Design approved by client → WordPress build + QA (3–6 min)…");
    } else await sleep(5000); // approved, design_generating, design_revision, provisioning, building, qa…
  }
  log(`✔ ${PROJECT_NAME} is "${await status()}". Open http://localhost:3000/admin/projects/${projectId}`);
  log(`  Client login: ${CLIENT.email} (password in apps/web/scripts/demo-seed.ts)`);
  await connection.close();
}

main()
  .catch((e) => {
    console.error("✖", (e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
