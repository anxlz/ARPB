// Downloads every unique `videoUrl` referenced in data/machines.json into
// public/machines/videos/, then rewrites videoUrl in both data/machines.json
// and lib/machines-seed.ts to point at the local path instead of the CDN.
//
// Why this is a script you run rather than something already done: this
// project was built in a sandbox with no outbound network access, so the
// actual download had to happen wherever this script is run instead — see
// README "Machine library" for details.
//
// Usage:
//   node scripts/download-videos.mjs
//
// Safe to re-run: already-downloaded files are skipped (by filename), so an
// interrupted run just picks up where it left off.

import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const MACHINES_JSON = path.join(ROOT, "data", "machines.json");
const SEED_TS = path.join(ROOT, "lib", "machines-seed.ts");
const VIDEO_DIR = path.join(ROOT, "public", "machines", "videos");
const LOCAL_PREFIX = "/machines/videos/";

function filenameFor(url) {
  const decoded = decodeURIComponent(new URL(url).pathname);
  const base = path.basename(decoded);
  // Sanitize: keep it filesystem-safe but human-readable (matches the
  // convention already used under public/machines/frames/).
  return base.replace(/[^a-zA-Z0-9.\-_]/g, "-");
}

async function downloadOne(url, destPath) {
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  const fileStream = createWriteStream(destPath);
  await finished(Readable.fromWeb(res.body).pipe(fileStream));
}

async function main() {
  await mkdir(VIDEO_DIR, { recursive: true });

  const machines = JSON.parse(await readFile(MACHINES_JSON, "utf-8"));
  const uniqueUrls = [...new Set(machines.map((m) => m.videoUrl).filter(Boolean))];
  console.log(`${uniqueUrls.length} unique video URLs to fetch`);

  const urlToLocal = new Map();
  let downloaded = 0;
  let skipped = 0;
  const failures = [];

  for (const [i, url] of uniqueUrls.entries()) {
    const filename = filenameFor(url);
    const destPath = path.join(VIDEO_DIR, filename);
    urlToLocal.set(url, LOCAL_PREFIX + filename);

    try {
      await stat(destPath);
      skipped++;
      continue;
    } catch {
      // doesn't exist yet, proceed to download
    }

    process.stdout.write(`[${i + 1}/${uniqueUrls.length}] ${filename} ... `);
    try {
      await downloadOne(url, destPath);
      downloaded++;
      console.log("done");
    } catch (err) {
      failures.push({ url, error: err.message });
      console.log("FAILED:", err.message);
    }
  }

  console.log(`\nDownloaded: ${downloaded}, already had: ${skipped}, failed: ${failures.length}`);
  if (failures.length) {
    console.log("\nFailed URLs (videoUrl left pointing at the CDN for these):");
    for (const f of failures) console.log(`  - ${f.url}\n    ${f.error}`);
  }

  // Only rewrite to local paths for URLs that actually downloaded
  // successfully (or already existed) — never point at a file that isn't
  // there.
  const failedUrls = new Set(failures.map((f) => f.url));
  for (const m of machines) {
    if (m.videoUrl && urlToLocal.has(m.videoUrl) && !failedUrls.has(m.videoUrl)) {
      m.videoUrl = urlToLocal.get(m.videoUrl);
    }
  }
  await writeFile(MACHINES_JSON, JSON.stringify(machines, null, 2) + "\n", "utf-8");
  console.log("\nRewrote data/machines.json videoUrl fields to local paths");

  // Mirror the same rewrite into lib/machines-seed.ts (line-level, so the
  // rest of the file's structure/comments are untouched).
  let seedSrc = await readFile(SEED_TS, "utf-8");
  let tsRewrites = 0;
  for (const [url, local] of urlToLocal) {
    if (failedUrls.has(url)) continue;
    const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`videoUrl:\\s*"${escaped}"`, "g");
    const next = seedSrc.replace(re, `videoUrl: "${local}"`);
    if (next !== seedSrc) tsRewrites++;
    seedSrc = next;
  }
  await writeFile(SEED_TS, seedSrc, "utf-8");
  console.log(`Rewrote ${tsRewrites} videoUrl values in lib/machines-seed.ts`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
