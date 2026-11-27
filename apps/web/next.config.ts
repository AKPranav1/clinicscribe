import type { NextConfig } from "next";
const config: NextConfig = {
  transpilePackages: ["@clinicscribe/contracts"],
  devIndicators: false,
  distDir: process.env.NODE_ENV === "production" ? ".next-production" : ".next",
};
export default config;
