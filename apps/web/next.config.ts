import type { NextConfig } from "next";
import path from "node:path";

// Env: apps/web/.env is a symlink to the single root .env (see .env.example).

const nextConfig: NextConfig = {
  // Every page in this app depends on the signed-in user, so rendering stays
  // fully dynamic. (cacheComponents / partialPrefetching are off on purpose.)
  transpilePackages: ["@acfb/db", "@acfb/shared", "@acfb/industries", "@acfb/design-spec", "@acfb/sections", "@acfb/ai"],
  serverExternalPackages: ["@temporalio/client", "pg"],
  turbopack: {
    root: path.resolve(process.cwd(), "../.."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // A client's page — its one website — lives at /admin/partners/{PID}/{AG-ID}[/qa|/content|/agent]
  // (src/lib/ids.ts) and is served by the /admin/projects/[id] pages; the PID travels along.
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/admin/partners/:pid/:ag(AG-[A-Za-z0-9]{10})", destination: "/admin/projects/:ag?_p=:pid" },
        { source: "/admin/partners/:pid/:ag(AG-[A-Za-z0-9]{10})/:rest*", destination: "/admin/projects/:ag/:rest*?_p=:pid" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [{ source: "/admin/platform/:path*", destination: "/admin/partners", permanent: false }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
