import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The desk is private and always reads the live database.
  cacheComponents: false,
  serverExternalPackages: ["pg", "bcryptjs"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
