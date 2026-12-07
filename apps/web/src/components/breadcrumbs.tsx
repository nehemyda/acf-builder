import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Where you are, and the way back: a back button to the parent page plus the full trail.
 * The last item is the current page (no link).
 */
export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  const parent = [...items].reverse().find((i) => i.href);
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-3">
      {parent?.href && (
        <Link
          href={parent.href}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface pl-2 pr-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-background"
        >
          <ChevronLeft size={16} /> Back
        </Link>
      )}
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-muted">
        {items.map((it, i) => (
          <li key={i} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight size={14} className="shrink-0 opacity-60" />}
            {it.href ? (
              <Link href={it.href} className="truncate hover:text-foreground hover:underline">
                {it.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate font-medium text-foreground">
                {it.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
