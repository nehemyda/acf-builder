import { readFileSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";
import { CheckCircle2, CircleAlert, XCircle } from "lucide-react";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { db, sql } from "@acfb/db";
import { Card, PageHeader } from "@/components/ui";
import { requireStaff } from "@/lib/session";
import { s3 } from "@/lib/storage";
import { temporalHealth } from "@/lib/temporal";
import { RefreshButton } from "./refresh";

export const metadata = { title: "System health" };

type Check = { name: string; level: "ok" | "warn" | "down"; detail: string; fix?: string };

function tcp(host: string, port: number, send?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const s = connect({ host, port, timeout: 2000 });
    let data = "";
    s.on("connect", () => (send ? s.write(send) : (s.end(), resolve("connected"))));
    s.on("data", (d) => {
      data += d.toString();
      s.end();
      resolve(data);
    });
    s.on("timeout", () => {
      s.destroy();
      reject(new Error("timeout"));
    });
    s.on("error", reject);
  });
}

async function http(url: string): Promise<number> {
  const r = await fetch(url, { signal: AbortSignal.timeout(3000), headers: { Host: "health.acfb.localhost" } });
  return r.status;
}

async function run(name: string, fn: () => Promise<Omit<Check, "name">>, fix?: string): Promise<Check> {
  const t = Date.now();
  try {
    const r = await fn();
    return { name, ...r, detail: `${r.detail} · ${Date.now() - t}ms`, fix: r.level === "ok" ? undefined : (r.fix ?? fix) };
  } catch (e) {
    return { name, level: "down", detail: (e as Error).message.slice(0, 140), fix };
  }
}

/**
 * Key checks read the .env file fresh: the running dev server only loads .env at
 * start-up, so process.env can be stale. Only presence (and model names) are shown.
 */
function envFile(): Record<string, string> {
  try {
    return Object.fromEntries(
      readFileSync(path.resolve(process.cwd(), ".env"), "utf8")
        .split("\n")
        .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
        .filter((m): m is RegExpMatchArray => Boolean(m))
        .map((m) => [m[1]!, m[2]!.trim()]),
    );
  } catch {
    return {};
  }
}
let ENV: Record<string, string> = {};
const key = (name: string) => Boolean(ENV[name] ?? process.env[name]);
const val = (name: string) => ENV[name] ?? process.env[name];

export default async function HealthPage() {
  await requireStaff();
  ENV = envFile();
  const up = "pnpm infra:up";
  const checks = await Promise.all([
    run("Postgres (app database)", async () => {
      await db.execute(sql`select 1`);
      return { level: "ok", detail: "connected" };
    }, up),
    run("Redis", async () => {
      const port = Number(new URL(process.env.REDIS_URL ?? "redis://localhost:6380").port || 6380);
      const r = await tcp("127.0.0.1", port, "PING\r\n");
      return { level: r.includes("PONG") ? "ok" : "down", detail: r.trim() };
    }, up),
    run("S3 storage (SeaweedFS)", async () => {
      await s3.send(new HeadBucketCommand({ Bucket: process.env.S3_BUCKET ?? "acfb-assets" }));
      return { level: "ok", detail: "bucket reachable" };
    }, up),
    run("Temporal + worker", async () => {
      const t = await temporalHealth();
      return { level: t.ok ? "ok" : "down", detail: t.ok ? `${t.workers} worker poller(s)` : (t.error ?? "down") };
    }, "pnpm temporal  ·  pnpm dev"),
    run("Mailpit (email)", async () => {
      const s = await http("http://localhost:8025/api/v1/info");
      return { level: s === 200 ? "ok" : "down", detail: `HTTP ${s}` };
    }, up),
    run("MariaDB (WordPress databases)", async () => {
      await tcp("127.0.0.1", 3307);
      return { level: "ok", detail: "port 3307 open" };
    }, up),
    run("Traefik (site router)", async () => {
      const s = await http(`http://127.0.0.1:${process.env.SITES_PORT ?? 8088}/`);
      return { level: s === 404 || s < 500 ? "ok" : "down", detail: `port ${process.env.SITES_PORT ?? 8088} answering (HTTP ${s})` };
    }, up),
    run("Gemini (AI design + agent)", async () => {
      const ok = key("GEMINI_API_KEY") && key("AI_MODEL_DESIGN");
      return { level: ok ? "ok" : "warn", detail: ok ? `model ${val("AI_MODEL_DESIGN")}` : "not configured — designs use the starter (no AI)", fix: "Add GEMINI_API_KEY and AI_MODEL_DESIGN to .env" };
    }),
    run("ACF Pro license", async () => ({
      level: key("ACF_PRO_KEY") ? "ok" : "down",
      detail: key("ACF_PRO_KEY") ? "key set" : "missing — site builds will stop at plugins",
      fix: "Add ACF_PRO_KEY to .env",
    })),
    run("Stock photos", async () => {
      const p = key("UNSPLASH_ACCESS_KEY") ? "Unsplash" : key("PEXELS_API_KEY") ? "Pexels" : val("STOCK_PHOTOS_OPENVERSE") === "1" ? "Openverse (low relevance)" : null;
      return { level: p ? "ok" : "warn", detail: p ?? "no provider — image placeholders stay", fix: "Add UNSPLASH_ACCESS_KEY (free) to .env" };
    }),
  ]);
  const down = checks.filter((c) => c.level === "down").length;
  const warn = checks.filter((c) => c.level === "warn").length;

  return (
    <>
      <PageHeader
        title="System health"
        subtitle={down ? `${down} service(s) down` : warn ? `All services up · ${warn} warning(s)` : "All systems go"}
        actions={<RefreshButton />}
      />
      <Card className="divide-y divide-border">
        {checks.map((c) => (
          <div key={c.name} className="flex items-start gap-3 p-4">
            {c.level === "ok" ? <CheckCircle2 className="mt-0.5 shrink-0 text-success" size={18} /> : c.level === "warn" ? <CircleAlert className="mt-0.5 shrink-0 text-warning" size={18} /> : <XCircle className="mt-0.5 shrink-0 text-danger" size={18} />}
            <div className="min-w-0 flex-1">
              <div className="font-medium">{c.name}</div>
              <div className="text-sm text-muted">{c.detail}</div>
              {c.fix && <div className="mt-1 font-mono text-xs text-foreground">Fix: {c.fix}</div>}
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}
