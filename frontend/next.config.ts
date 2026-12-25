import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.SPEKTRE_STANDALONE === "1" ? "standalone" : undefined,
  devIndicators: false,
  images: { unoptimized: true },
  async rewrites() {
    const backend = process.env.BACKEND_ORIGIN ?? "http://127.0.0.1:8100";
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
