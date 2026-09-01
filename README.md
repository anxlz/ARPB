# Ahmed Reda — Program Builder

A Next.js + shadcn-style UI for building member workout programs with a
categorized machine picker (instead of scanning a handwritten sheet), and
generating a matching black-and-white branded PDF built by hand earlier in
this project.

## Status — read this first

This project was hand-edited in a sandbox with **no network access**
(`npm install` fails with `403`/`host_not_allowed` against every registry
from inside that sandbox) — so most of it was verified by static checks and
by exercising the Python side directly, not by a real `npm run build`.
Since then, `npm install` and `pip install -r requirements.txt` have both
been run successfully on a real machine (Windows, Python 3.14), so treat
this as current status rather than a standing disclaimer:

- ✅ **The Python side is fully tested end to end**, including through real
  HTTP requests: `pdf_engine.render_program_pdf` / `render_program_images`
  were exercised directly, and both `api/generate-pdf.py`'s and
  `api/generate-images.py`'s Flask `app`s were each run as a real dev
  server and hit with an actual `POST` (not just Flask's test client) —
  all three produced valid output (`%PDF-...` header with the right page
  count; a zip whose entries all `Image.open().verify()` as real PNGs).
- ✅ Every TypeScript file has been checked with the real `tsc` compiler
  (not just brace-balance heuristics) after every change in this project's
  history; the only errors it reports are "can't find module" for packages
  that only exist after `npm install`, which is expected without
  `node_modules`. `data/machines.json` and `lib/machines-seed.ts` are
  checked for id parity (currently 405/405) after any machine-library edit.
- ✅ `npm install` has been confirmed working on Windows (after pinning
  `next`/`react`/`react-dom` off the vulnerable versions they shipped
  with — see "Dependency pins" below).
- Still worth doing before a first deploy: a real `npm run build` on the
  actual target platform (Vercel), since that's the one step this sandbox
  still can't run.

## Setup

```bash
npm install
pip install -r requirements.txt   # Flask + Pillow, needed for local PDF/image generation
npm run dev:all
```

Open http://localhost:3000. You should see the program builder: a
member/trainer name form, a tab per day, a categorized machine picker, and
"Generate PDF" / "Generate Images" buttons.

`api/generate-pdf.py` and `api/generate-images.py` are each a **standalone
Vercel Python Function** — on Vercel they're served directly by Vercel's
router, but `next dev` on its own has no idea those files exist, so either
button would just 404. `npm run dev:all` starts all three processes
together: `next dev` on :3000, the PDF Flask dev server on :8000, and the
images Flask dev server on :8001, with dev-only rewrites in
`next.config.mjs` that proxy `/api/generate-pdf` and `/api/generate-images`
to their matching dev server. Equivalent to running these in three
terminals:

```bash
npm run dev             # Next.js app on :3000
npm run dev:api         # Flask PDF API on :8000
npm run dev:api-images  # Flask images API on :8001
```

Fonts are bundled at `assets/fonts/` (DejaVu Sans/Sans-Bold), so rendering
looks the same locally, in CI, and on Vercel — no dependency on system font
paths.

### Dependency pins, and why

- **`next`/`react`/`react-dom` are pinned to 15.1.9 / 19.0.1** (not 15.1.0 /
  19.0.0). Those were the original versions and carry
  [CVE-2025-66478](https://nextjs.org/blog/CVE-2025-66478) / CVE-2025-55182 —
  a CVSS 10.0 unauthenticated RCE in the React Server Components protocol
  that affects every Next.js 15.x/16.x App Router app, this one included.
  There's no workaround short of upgrading; if you ever bump these further,
  stay on a patched line (15.0.5, 15.1.9, 15.2.6, 15.3.6, 15.4.8, 15.5.7, or
  16.0.7+) rather than reverting. `package-lock.json` was deleted so the
  first `npm install` regenerates it against the patched versions instead of
  resolving the old vulnerable ones.
- **`Pillow` in `requirements.txt` is `>=12.0`**, not the exact `==11.0.0`
  pin it started as. Pillow 11.0.0 predates Python 3.14 and has no prebuilt
  Windows wheel for it, so `pip install` tries to compile it from source and
  fails on a missing zlib header. Pillow 12.x ships wheels for Python
  3.9–3.14, so this installs cleanly on whichever supported Python you're
  running.

## UI

- **Design system**: [shadcn/ui](https://ui.shadcn.com) primitives already
  live in `components/ui/` (button, card, input, select, switch, tabs,
  badge, label), themed with a black-and-white ("Neutral") palette in
  `app/globals.css` / `tailwind.config.ts` — no brand hue, contrast and
  weight carry the hierarchy instead. This build's header, toggles, and
  layout polish were hand-built on top of those same primitives in the
  [Shadcn Studio](https://shadcnstudio.com) style (clean navbar block,
  icon-button toggles) — this sandbox has no network access, so nothing was
  pulled live from their CLI/registry; if you want an exact Shadcn Studio
  block, their site has a copy-paste/CLI flow for it.
- **Light/dark mode**: toggle in the header (moon/sun icon). No `next-themes`
  dependency — a small inline script in `app/layout.tsx` applies the saved
  preference (or OS preference on first visit) before paint, and
  `components/theme-toggle.tsx` flips the `dark` class + remembers the
  choice in `localStorage`. Dark tokens are the `.dark { ... }` block in
  `app/globals.css`.
- **English/Arabic**: toggle in the header (globe icon). `lib/i18n.ts` holds
  the string dictionary, `components/language-provider.tsx` is the context
  (`useLanguage()` → `t(key)`, `locale`, `toggleLocale`), and switching sets
  `dir="rtl"`/`lang="ar"` on `<html>`. Exercise/machine names in
  `lib/machines-seed.ts` are data, not UI chrome, and stay in English for
  now (except the 7 general warm-up drills, which do have an Arabic name —
  see "Machine library" below) — translating the full 405-machine library
  is a separate effort.

## Machine library

`lib/machines-seed.ts` now has **384 machines** — see "Only
machines with real media" below), of which **345 have real thumbnails**:

- The original **22** hand-verified entries from actual recorded machine
  clips (Mohamed Fathy's program) — unchanged.
- **309 more**, added from `frames.zip` (334 recorded clip-frame thumbnails
  in total; 14 of them matched — and were merged into — existing placeholder
  rows below, so they don't appear twice). Names, categories, and equipment
  were derived from the clip filenames, which already followed the gym's
  `name_equipment.jpg` convention — not scraped from any third-party
  database. Thumbnails live in `public/machines/frames/`.
- **336 machines have a `videoUrl`** (from a separate exercise-media CSV
  export — 340 usable rows after dropping rows with no real video:
  `not_found`/`skipped_no_media` statuses, and a handful of rows whose
  "video" was actually a generic placeholder page, not real footage).
  Matching a CSV row to an existing machine required care — matching on
  name alone produced wrong cross-equipment matches (e.g. "Shrug (Smith
  Machine)" landing on the existing Barbell entry), so the import script
  matches on (name, equipment) together, and a bag-of-words safety pass
  afterward caught reordered-name duplicates (e.g. "Calf Raise - Standing"
  vs. the existing "Standing Calf Raise Machine") before they became
  near-duplicate entries. Along the way it also corrected a handful of
  existing entries that had a placeholder `equipment: "Bodyweight"`/`"None"`
  value from the original seed (e.g. "Clean And Jerk" → Barbell, "Lat
  Pulldown Widegrip" → Cable). Only **4 rows** were genuinely new exercises.
  Not scraped from a third-party database — these are the gym's own
  recorded clips, uploaded to their own Supabase storage.
- **Videos are still served from that Supabase CDN, not `public/`.**
  Downloading 334 video files requires outbound network access this
  sandbox doesn't have (`bash` gets a `403 host_not_allowed` on the CDN
  host; `web_fetch` refuses URLs that didn't come from a search/fetch
  result in-session, and these came from an uploaded CSV). Run
  `npm run import:videos` once on a machine with normal internet access —
  it downloads every unique `videoUrl` into `public/machines/videos/` and
  rewrites `videoUrl` in both `data/machines.json` and
  `lib/machines-seed.ts` to the local path, so the CDN is only used for
  that one-time import. Safe to re-run (skips files it already has).
- **Only machines with real media survive.** Any entry with neither a
  `thumbnailUrl` nor a `videoUrl` was removed outright — 46 total. That
  first pass had no real equivalent for 21 of the 23 warm-up drills, so
  those got removed too rather than faked with a mismatched photo. All 23
  are back now (see below) — 7 have a real photo or video, 16 use an
  original pictogram icon.
- **All 23 warm-up drills have media again.** 7 have a real photo and/or
  video — Treadmill Walk, Cycling, Elliptical, Reverse Lunge, Walking
  Lunges, Glute Bridges, and Cossack Squat. For the remaining 16
  (Jumping Jacks, Bodyweight Squat, Cat-Cow, Band Pull-Aparts, etc.), no
  real photo/video exists anywhere in the data — the original CSV had
  already flagged these `skipped_no_media`. Rather than reuse a
  *different* movement's photo (misleading — e.g. a loaded Front Squat
  for "Bodyweight Squat") or scrape unlicensed stock photos into the
  codebase (a real copyright/licensing risk for a commercial app), each
  got an original black-and-white stick-figure pictogram instead, drawn to
  match the app's existing monochrome style — see `public/machines/icons/`
  and the generator at `/home/claude/icons/generate.py` (sandbox-local; not
  part of the repo). All three subgroups (General Warm-up, Lower Body,
  Upper Body) now have their full original exercise list.
- **Hover to preview, click to watch**: any machine with a `videoUrl` shows
  an autoplaying muted loop on hover (in the picker grid and on exercise
  rows), and clicking it opens a popup with the video and exercise name —
  see `components/video-thumbnail.tsx` / `components/video-modal.tsx`. In
  the picker, clicking the thumbnail specifically opens the popup;
  clicking elsewhere on the card still selects the exercise as before.

`data/machines.json` is a generated snapshot of `lib/machines-seed.ts` (id,
name, category, equipment, thumbnailUrl) that the Python PDF function reads

at request time, so it doesn't need its own copy of the TypeScript seed
data. **Regenerate it whenever `lib/machines-seed.ts` changes** — there's no
build-time hook wired up yet, so for now this is a manual step (a small
Node or Python script that parses the `machines` array and writes the JSON
file back out; the shape must stay `{id, name, category, equipment,
thumbnailUrl?}[]`). Skipping this makes the PDF silently print "Unknown
machine" for anything only added to the TS file — that's what happened when
the Warmup entries were first added here; both files are back in sync now
(same 405 ids in each, verified by diffing the id sets).

## Architecture notes

- **State is in-memory only** (React `useState` in `app/page.tsx`) — nothing
  persists on refresh yet. Postgres (Neon or Vercel Postgres) is the natural
  next slice; `lib/types.ts` is already shaped to map onto a Prisma/Drizzle
  schema without much rework.
- **PDF and image generation both run natively on Vercel** —
  `api/generate-pdf.py` and `api/generate-images.py` are each a standalone
  Vercel Python Function (a Flask `app`) that Vercel's Python runtime picks
  up automatically alongside the Next.js app; no config beyond `vercel.json`
  (which just bumps memory/timeout for each function) is needed. Both share
  their rendering code via `pdf_engine.py` at the repo root —
  `_build_pages()` builds the same list of (name, PIL Image) pages once,
  `render_program_pdf()` assembles them into one PDF and
  `render_program_images()` PNG-encodes each one for `api/generate-images.py`
  to zip — so the two outputs can't drift out of sync with each other. The
  old approach — a Node API route spawning a local `python3` subprocess —
  has been removed; it never would have worked on Vercel's Node serverless
  functions in the first place.
- **No auth yet** — single-tenant, anyone who can reach the app can use it.
  Fine for an internal v1, not for anything public.
- **Thumbnail path bug (found and fixed):** `enrich_program` used to
  compute `thumbnailFile` as `os.path.basename(thumbnailUrl)`, which drops
  any subdirectory. Since only the original 22 hand-verified machines live
  directly in `public/machines/` — everything else is under `frames/` or
  `icons/` — this silently sent every one of those (300+ machines) to the
  blank-placeholder fallback in the PDF/images output, even though the
  exact same thumbnail displays fine in the web app (which uses
  `thumbnailUrl` directly, unaffected). It went unnoticed because every
  PDF test in this project so far happened to use a Chest-category
  exercise from that original 22. Fixed by stripping the fixed
  `/machines/` prefix instead of taking the basename, so `frames/...` and
  `icons/...` are preserved. Verified by re-rendering with an `icons/`
  warm-up entry and a `frames/` machine (Elliptical) in the same PDF and
  visually confirming both show their real image.
- The black-and-white theme lives in two places that need to stay in sync
  if it changes: `tailwind.config.ts` / `app/globals.css` (web UI, HSL
  tokens) and the grayscale RGB constants at the top of `pdf_engine.py`
  (PDF/images) — there's no shared source of truth between the two, just
  matching values kept in sync by hand.

## Deploying

1. Get `npm run build` passing locally first.
2. Push to a GitHub repo, import it in the Vercel dashboard, deploy. Vercel
   auto-detects the Next.js app and both Python functions
   (`api/generate-pdf.py`, `api/generate-images.py`, via `requirements.txt`
   at the repo root) — no extra configuration needed beyond what's already
   in `vercel.json`.
3. Add a Postgres database and wire up persistence when you're ready to move
   past in-memory state.

## Related

See the `h2o-gym-program-builder` Claude skill for the full architecture
plan, data model, design tokens, and the licensing note on why this project
doesn't scrape FitNotes X's exercise database.
