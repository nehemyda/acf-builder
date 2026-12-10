import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Page links for a server-paged list: "Showing 26–50 of 340" + numbered pages. */
export function Pager({ page, size, total, href, className }: { page: number; size: number; total: number; href: (page: number) => string; className?: string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (total === 0) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);
  // 1 … 4 5 [6] 7 8 … 20
  const nums = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const item = "inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-xs tabular-nums";
  return (
    <nav aria-label="Pages" className={cn("mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-muted", className)}>
      <span className="tabular-nums">
        {from > to ? `Page ${page} is empty` : `Showing ${from}–${to} of ${total}`}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          {page > 1 ? (
            <Link href={href(page - 1)} className={cn(item, "border-border bg-surface hover:text-foreground")} aria-label="Previous page">
              <ChevronLeft size={14} />
            </Link>
          ) : (
            <span className={cn(item, "border-border opacity-40")} aria-hidden>
              <ChevronLeft size={14} />
            </span>
          )}
          {nums.map((n, i) => (
            <span key={n} className="flex items-center gap-1">
              {i > 0 && n - nums[i - 1]! > 1 && <span className="px-1">…</span>}
              <Link
                href={href(n)}
                aria-current={n === page ? "page" : undefined}
                className={cn(item, n === page ? "border-primary bg-primary font-medium text-white" : "border-border bg-surface hover:text-foreground")}
              >
                {n}
              </Link>
            </span>
          ))}
          {page < pages ? (
            <Link href={href(page + 1)} className={cn(item, "border-border bg-surface hover:text-foreground")} aria-label="Next page">
              <ChevronRight size={14} />
            </Link>
          ) : (
            <span className={cn(item, "border-border opacity-40")} aria-hidden>
              <ChevronRight size={14} />
            </span>
          )}
        </div>
      )}
    </nav>
  );
}
