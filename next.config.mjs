/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ]
  },
  // The translate button only shows when the server can translate; inlined into the client at build time
  env: {
    NEXT_PUBLIC_TRANSLATION_ENABLED: process.env.ANTHROPIC_API_KEY ? "1" : "",
    // Usage counting (lib/track.ts) only sends events once the Upstash Redis store is connected
    NEXT_PUBLIC_STATS_ENABLED:
      (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) &&
      (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)
        ? "1"
        : "",
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig