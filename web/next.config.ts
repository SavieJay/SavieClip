import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app is almost entirely signed-in, per-user pages, so it uses the
  // request-time rendering model rather than Cache Components.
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
