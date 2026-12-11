// Next.js config: bundles the call data folder with the server functions, wires the Tailwind CSS loader for
// Turbopack, and sets the security headers every response carries.
import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // No CSP on purpose: Next's inline scripts, Recharts' inline styles and the audio from huggingface.co would each
  // need a verified allowance, and a wrong 1 breaks the replay.
  // /about moved into /demo (the hash, such as #differs, is kept by the browser)
  async redirects() {
    return [{ source: "/about", destination: "/demo", permanent: true }];
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Pages read web/data/*.json at request time, so the folder has to ship with the server functions.
  outputFileTracingIncludes: { "/**": ["./data/**/*"] },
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
