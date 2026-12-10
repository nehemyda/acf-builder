import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import type { ProjectStatus } from "@acfb/shared";
import { cn } from "@/lib/utils";

/** The client's view of the pipeline: six plain steps. */
export const CLIENT_STEPS: { key: string; label: string; statuses: ProjectStatus[] }[] = [
  { key: "content", label: "Content", statuses: ["draft", "changes_requested"] },
  { key: "review", label: "Our review", statuses: ["submitted", "in_review", "approved"] },
  { key: "design", label: "Design", statuses: ["design_generating", "design_failed", "design_internal_review", "design_revision"] },
  { key: "approve", label: "Your approval", statuses: ["design_client_review", "design_approved"] },
  { key: "build", label: "Building", statuses: ["provisioning", "building", "build_failed", "qa", "qa_failed", "ready_for_launch", "launching"] },
  { key: "live", label: "Live", statuses: ["live"] },
];

export interface ClientNext {
  /** One sentence for the client. */
  text: string;
  /** The client has something to do. */
  yourTurn: boolean;
  action?: { label: string; href: string; external?: boolean };
}

/** What happens next, in the client's words (and what they can click). */
export function clientNext(p: { id: string; status: ProjectStatus }, opts: { liveUrl?: string | null; etaMin?: number | null } = {}): ClientNext {
  const eta = opts.etaMin ? ` Usually about ${opts.etaMin} min.` : "";
  switch (p.status) {
    case "draft":
      return { text: "Fill in your website content and submit it.", yourTurn: true, action: { label: "Continue the form", href: `/portal/projects/${p.id}` } };
    case "changes_requested":
      return { text: "We need a few updates to your content.", yourTurn: true, action: { label: "See what to change", href: `/portal/projects/${p.id}` } };
    case "submitted":
    case "in_review":
      return { text: "Our team is reviewing your content. We'll email you.", yourTurn: false };
    case "approved":
    case "design_generating":
      return { text: `We're designing your website.${eta}`, yourTurn: false };
    case "design_failed":
    case "design_internal_review":
    case "design_revision":
      return { text: "Our team is preparing your design. We'll email you when it's ready.", yourTurn: false };
    case "design_client_review":
      return { text: "Your design is ready! Review each page, comment, and approve.", yourTurn: true, action: { label: "Review your design", href: `/preview/${p.id}` } };
    case "design_approved":
    case "provisioning":
    case "building":
    case "qa":
      return { text: `You approved the design. We're building your website.${eta}`, yourTurn: false };
    case "build_failed":
    case "qa_failed":
      return { text: "We're finishing a few checks on your website.", yourTurn: false };
    case "ready_for_launch":
    case "launching":
      return { text: "Your website is built and checked. We're getting it ready to go live.", yourTurn: false };
    case "live":
      return {
        text: "Your website is live. 🎉",
        yourTurn: false,
        action: opts.liveUrl ? { label: "Visit your website", href: opts.liveUrl, external: true } : undefined,
      };
    case "on_hold":
      return { text: "This project is on hold. Contact your project manager.", yourTurn: false };
    default:
      return { text: "This project is closed.", yourTurn: false };
  }
}

/** Six dots: done / current / to come. */
export function ClientSteps({ status, className }: { status: ProjectStatus; className?: string }) {
  const current = CLIENT_STEPS.findIndex((s) => s.statuses.includes(status));
  if (current < 0) return null;
  return (
    <ol className={cn("grid grid-cols-6", className)} aria-label="Progress">
      {CLIENT_STEPS.map((s, i) => {
        const done = i < current || (status === "live" && i === current);
        const now = i === current && status !== "live";
        return (
          <li key={s.key} className="relative flex flex-col items-center gap-1 text-center" aria-current={now ? "step" : undefined}>
            {i < CLIENT_STEPS.length - 1 && (
              <span className={cn("absolute left-[calc(50%+10px)] right-[calc(-50%+10px)] top-[7px] h-0.5 rounded", i < current ? "bg-success" : "bg-border")} />
            )}
            <span
              className={cn(
                "relative grid h-4 w-4 place-items-center rounded-full border-2",
                done && "border-success bg-success text-white",
                now && "border-primary bg-primary-soft",
                !done && !now && "border-border bg-surface",
              )}
            >
              {done && <Check size={9} strokeWidth={3.5} />}
              {now && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
            </span>
            <span className={cn("text-[10px] leading-tight", i === current ? "font-medium text-foreground" : "text-muted")}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** The "what next" line with its button. */
export function NextAction({ next }: { next: ClientNext }) {
  return (
    <div className={cn("rounded-lg px-3 py-2.5 text-sm", next.yourTurn ? "bg-primary-soft" : "bg-background")}>
      {next.yourTurn && <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary">Your turn</div>}
      <p>{next.text}</p>
      {next.action &&
        (next.action.external ? (
          <a href={next.action.href} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline">
            {next.action.label} <ArrowRight size={14} />
          </a>
        ) : (
          <Link href={next.action.href} className="mt-2 inline-flex items-center gap-1 font-medium text-primary hover:underline">
            {next.action.label} <ArrowRight size={14} />
          </Link>
        ))}
    </div>
  );
}
