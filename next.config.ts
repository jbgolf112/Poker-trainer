import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  outputFileTracingIncludes: {
    "/api/**": ["./data/**", "./migrations/**"],
    "/*": ["./data/**", "./migrations/**"],
  },
};

export default nextConfig;
