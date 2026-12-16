import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  devIndicators: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
  // On the server, Tailscale sends /api to the API. Only development needs this.
  async rewrites() {
    if (!isDev) return [];
    return [{ source: "/api/:path*", destination: "http://127.0.0.1:8010/api/:path*" }];
  },
};

export default config;
