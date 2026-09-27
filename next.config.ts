import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    // The setup guide now lives on the dashboard.
    return [{ source: "/setup", destination: "/dashboard", permanent: false }];
  },
  async headers() {
    return [
      {
        // Sign-in and consent pages must never be framed (clickjacking).
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
