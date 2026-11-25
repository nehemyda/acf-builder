import Link from "next/link";
import { Coins } from "lucide-react";
import { projectUsage } from "@acfb/db/usage";
import { Card } from "@/components/ui";

const fmtN = (n: number) => n.toLocaleString("en-US");
const usd = (n: number) => `$${n.toFixed(2)}`;
const fmtT = (ms: number) => (ms <= 0 ? "—" : `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`);

const KIND: Record<string, { label: string; dot: string }> = {
  design: { label: "AI design", dot: "bg-primary" },
  review: { label: "Visual review", dot: "bg-warning" },
  revision: { label: "Client revisions", dot: "bg-success" },
  agent: { label: "AI agent edits", dot: "bg-muted" },
};

/** Right-panel card on the admin project page: Gemini tokens, est. cost and machine time for this site. */
export async function UsageCard({ projectId }: { projectId: string }) {
  const [u] = await projectUsage({ projectId });
  if (!u) return null;

  const byKind = new Map<string, { calls: number; input: number; output: number; cost: number }>();
  for (const r of u.rows) {
    const k = byKind.get(r.kind) ?? { calls: 0, input: 0, output: 0, cost: 0 };
    byKind.set(r.kind, { calls: k.calls + r.calls, input: k.input + r.input, output: k.output + r.output, cost: k.cost + r.cost });
  }

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-2 font-semibold">
          <Coins size={16} className="text-muted" /> AI usage
        </h3>
        <Link href="/admin/usage" className="text-xs text-primary hover:underline">
          All sites
        </Link>
      </div>

      {u.total.calls === 0 ? (
        <p className="text-sm text-muted">No AI calls yet for this site.</p>
      ) : (
        <>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight">{usd(u.total.cost)}</div>
              <div className="text-xs text-muted">estimated · {fmtN(u.total.calls)} AI calls</div>
            </div>
            <div className="text-right text-xs text-muted tabular-nums">
              <div>{fmtN(u.total.input)} in</div>
              <div>{fmtN(u.total.output)} out</div>
            </div>
          </div>

          {u.total.cost > 0 && (
            <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-background" aria-hidden>
              {[...byKind].map(([k, v]) => (
                <div key={k} className={KIND[k]?.dot ?? "bg-muted"} style={{ width: `${(v.cost / u.total.cost) * 100}%` }} />
              ))}
            </div>
          )}

          <ul className="mt-3 space-y-1.5 text-sm">
            {[...byKind].map(([k, v]) => (
              <li key={k} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${KIND[k]?.dot ?? "bg-muted"}`} />
                  {KIND[k]?.label ?? k}
                </span>
                <span className="tabular-nums text-muted">
                  {fmtN(v.input + v.output)} tok · <span className="font-medium text-foreground">{usd(v.cost)}</span>
                </span>
              </li>
            ))}
          </ul>

          {u.reviewMissing && (
            <p className="mt-3 rounded-md bg-warning/10 px-2 py-1.5 text-xs text-warning">
              The visual review&apos;s tokens weren&apos;t recorded for this design (made before review tracking), so the real cost is higher.
            </p>
          )}
        </>
      )}

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-3 text-center">
        <div>
          <div className="text-[11px] text-muted">Design</div>
          <div className="text-sm font-medium tabular-nums">{fmtT(u.designMs)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted">Build + QA</div>
          <div className="text-sm font-medium tabular-nums">{fmtT(u.buildMs)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted">Total</div>
          <div className="text-sm font-semibold tabular-nums">{fmtT(u.designMs + u.buildMs)}</div>
        </div>
      </div>
    </Card>
  );
}
