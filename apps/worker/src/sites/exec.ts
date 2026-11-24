import { spawn } from "node:child_process";

export interface RunOpts {
  input?: string | Buffer;
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  timeoutMs?: number;
  /** Values to mask in error messages (passwords, keys). */
  secrets?: string[];
}

/** Runs a command; rejects with the stderr tail on failure. Secrets are masked in errors. */
export function run(cmd: string, args: string[], opts: RunOpts = {}): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env } });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    const timer = opts.timeoutMs ? setTimeout(() => p.kill("SIGKILL"), opts.timeoutMs) : undefined;
    p.on("error", reject);
    p.on("close", (code) => {
      if (timer) clearTimeout(timer);
      const stdout = Buffer.concat(out).toString();
      const stderr = Buffer.concat(err).toString();
      if (code === 0) return resolve({ stdout, stderr });
      let msg = `${cmd} ${args.slice(0, 3).join(" ")} … failed (${code}): ${(stderr || stdout).trim().slice(-800)}`;
      for (const s of opts.secrets ?? []) if (s) msg = msg.split(s).join("***");
      reject(new Error(msg));
    });
    if (opts.input !== undefined) p.stdin.end(opts.input);
    else p.stdin.end();
  });
}

export const docker = (args: string[], opts?: RunOpts) => run("docker", args, opts);

/** WP-CLI inside a site container, as www-data. */
export function wp(container: string, args: string[], opts?: RunOpts) {
  return docker(["exec", "-u", "www-data", container, "wp", "--path=/var/www/html", ...args], opts);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
