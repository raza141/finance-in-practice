import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // Instructor photo uploads (PhotoStorage caps them at 4 MB; Vercel's request limit is 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "4.5mb" } },
  // One host for search engines: www permanently redirects to the apex.
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "www.financeinpractice.me" }],
        destination: "https://financeinpractice.me/:path*",
        permanent: true,
      },
      // The calculator moved before launch; keep old links working.
      { source: "/calculator", destination: "/financial-calculator", permanent: true },
      // Short bio link for Instagram (@ask.fip); temporary so the target can change without browsers caching it.
      { source: "/ig", destination: "/?utm_source=instagram&utm_medium=bio", permanent: false },
      // Same for YouTube (channel links, video descriptions, end screens).
      { source: "/yt", destination: "/?utm_source=youtube&utm_medium=video", permanent: false },
    ];
  },
  // Baseline hardening. HSTS comes from Vercel. No full CSP yet: inline scripts and the 3D scenes would need nonces.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Only our own pages may frame us (the article editor previews in an iframe): no clickjacking.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Invoice links carry their secret token in the path: other sites only ever see our origin.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Geolocation for our own pages only: the student portal's "use my current location" map pin.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
