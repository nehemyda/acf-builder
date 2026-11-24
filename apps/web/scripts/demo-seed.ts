/**
 * Demo backup project (docs/07 "Fallbacks"): builds "Golden Fork Trattoria" — a
 * FICTIONAL restaurant — end to end through the real pipeline and stops at
 * "Ready for launch". Safe to re-run: skips if the project exists.
 *
 * Run (with pnpm infra:up, pnpm temporal and pnpm dev running): pnpm demo:seed
 * Takes ~8–12 minutes (AI design, WordPress build, QA).
 */
import { Client, Connection } from "@temporalio/client";
import { buildFormTemplate, computeCompleteness, type Answers } from "@acfb/industries";
import { projectWorkflowId, TASK_QUEUE, type ProjectStatus, type TransitionRequest } from "@acfb/shared";
import { approvals, clients, db, designs, eq, formSubmissions, memberships, organizations, pool, projects, user, writeAudit, and } from "@acfb/db";
import { createUserWithPassword } from "../src/lib/users";

const CLIENT = { business: "Golden Fork Trattoria", contact: "Giulia Romano (demo)", email: "goldenfork@acfb.localhost", password: "Demo-Golden-2026" };

const ANSWERS: Answers = {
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
  let p = await db.query.projects.findFirst({ where: and(eq(projects.organizationId, org.id), eq(projects.name, CLIENT.business)) });
  const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? "localhost:7233" });
  const temporal = new Client({ connection });
  if (!p) {
    const template = buildFormTemplate("restaurant");
    const { score, missingRequired } = computeCompleteness(template, ANSWERS);
    if (missingRequired.length) throw new Error(`Demo answers miss required fields: ${missingRequired.map((m) => m.fieldId).join(", ")}`);
    [p] = await db.insert(projects).values({ organizationId: org.id, clientId: client!.id, name: CLIENT.business, industry: "restaurant", status: "draft" }).returning();
    await db.insert(formSubmissions).values({ projectId: p!.id, version: 0, templateVersion: template.version, data: ANSWERS, completeness: score, isDraft: true });
    await db.insert(formSubmissions).values({ projectId: p!.id, version: 1, templateVersion: template.version, data: ANSWERS, completeness: score, isDraft: false, submittedBy: clientUser!.id, submittedAt: new Date() });
    await writeAudit(db, { organizationId: org.id, actorType: "system", actorId: null, action: "project.created", entityType: "project", entityId: p!.id, after: { name: CLIENT.business }, meta: { source: "demo-seed" } });
    await temporal.workflow.start("projectWorkflow", { taskQueue: TASK_QUEUE, workflowId: projectWorkflowId(p!.id), args: [{ projectId: p!.id }] });
    log(`Created project ${p!.id} (form ${score}% complete)`);
  } else {
    log(`Resuming "${CLIENT.business}" (status: ${p.status})`);
  }
  const projectId = p!.id;
  const handle = temporal.workflow.getHandle(projectWorkflowId(projectId));
  const move = (req: TransitionRequest) => handle.executeUpdate("transition", { args: [req] });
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
  log(`✔ ${CLIENT.business} is "${await status()}". Open http://localhost:3000/admin/projects/${projectId}`);
  log(`  Client login: ${CLIENT.email} (password in apps/web/scripts/demo-seed.ts)`);
  await connection.close();
}

main()
  .catch((e) => {
    console.error("✖", (e as Error).message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
