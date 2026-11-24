import "server-only";

/** Reads a required env var; fails loudly instead of silently using an empty value. */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}. Check the root .env (apps/web/.env links to it).`);
  return v;
}
