import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The floating dev badge overlaps the footer and every design screenshot;
  // it has no effect on production builds.
  devIndicators: false,
  // Dev only: lets the dev server be opened as 127.0.0.1 as well as localhost.
  // They are separate origins with separate storage, which makes them two
  // "devices" for testing device sync against one dev server.
  allowedDevOrigins: ["127.0.0.1"],
  // The root layout reads tokens.css from disk (lib/server/tokens.ts) for the
  // theme-color meta tag. Static pages do that at build time, but dynamic ones
  // (/positions/[id], /fx/[pair]) render per request, and the webpack build's
  // trace doesn't see a readFileSync path, so the file must ship with them.
  outputFileTracingIncludes: {
    "/**": ["./styles/navy-stream/tokens.css"],
  },
  // AGENTS.md is written by hand. From 16.5, `next dev` otherwise rewrites
  // managed instruction blocks in it on every start, leaving the tree dirty.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
