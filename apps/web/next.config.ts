import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@clinicscribe/contracts"],
  devIndicators: false,
  distDir: process.env.NODE_ENV === "production" ? ".next-production" : ".next",
  // One public port: the browser calls /api/* and Next.js forwards it to the
  // API server on the same machine.
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000"}/:path*`,
      },
    ];
  },
};
export default config;
