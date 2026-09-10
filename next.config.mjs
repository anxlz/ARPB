/** @type {import('next').NextConfig} */
const nextConfig = {
  // Every `thumbnailUrl` in the current machine library is a local
  // `/machines/...` path, so `next/image` doesn't strictly need this today
  // — but exercise images are otherwise served from this gym's Supabase
  // storage bucket (see the exercise-media CSV import in lib/machines-seed.ts
  // videoUrl values), so a future thumbnailUrl pointing at that same host
  // needs to be allowed here or Next's image optimizer will reject it at
  // request time. Scoped to exactly this bucket's path, not the whole
  // Supabase domain space, and additive — it doesn't touch/replace any
  // other image domain config.
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "yqgsxvmtwuyyffmgbcpv.supabase.co",
        pathname: "/storage/v1/object/public/exercise-media/**",
      },
    ],
  },
  // `api/generate-pdf.py` and `api/generate-images.py` are standalone
  // Vercel Python Functions (see vercel.json). In production, Vercel's own
  // router serves each directly at its path *before* the Next.js app is
  // ever invoked, so these rewrites never apply there.
  //
  // Locally, `next dev` only knows about the Next.js app — it has no idea
  // those Python files exist — so a POST to either path would just fall
  // through to Next's own 404 page (that's the original "Generate PDF"
  // bug). These rewrites proxy each request, server-side, to its matching
  // Flask dev server, started by `npm run dev:api` / `npm run dev:api-images`
  // (or both at once via `npm run dev:all` — see package.json / README
  // "Setup"). Two separate dev servers (:8000 and :8001) because each
  // Python file is its own isolated Vercel Function in production, so they
  // don't share a Flask app there either.
  async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      {
        source: "/api/generate-pdf",
        destination: "http://127.0.0.1:8000/api/generate-pdf",
      },
      {
        source: "/api/generate-images",
        destination: "http://127.0.0.1:8001/api/generate-images",
      },
    ];
  },
};

export default nextConfig;
