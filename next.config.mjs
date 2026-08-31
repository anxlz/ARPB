/** @type {import('next').NextConfig} */
const nextConfig = {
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
