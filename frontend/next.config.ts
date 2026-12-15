import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Compression would buffer server-sent events (AI tutor streaming).
  compress: false,
  poweredByHeader: false,
  reactStrictMode: true,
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
