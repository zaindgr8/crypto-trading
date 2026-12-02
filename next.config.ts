import type { NextConfig } from "next";

// Tailwind v4 with Turbopack needs its loader registered explicitly.
// @tailwindcss/turbopack was installed but never referenced anywhere, so
// `@import "tailwindcss"` in globals.css was a no-op and the production
// CSS shipped with zero utilities (427 bytes of custom CSS only).
const nextConfig: NextConfig = {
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
