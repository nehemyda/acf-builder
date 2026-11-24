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
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
