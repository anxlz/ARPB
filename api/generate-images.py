"""
Vercel Python Function: POST /api/generate-images

Same input (a Program JSON body) and the same rendered pages as
/api/generate-pdf, but packaged as a zip of standalone PNGs instead of one
PDF — for trainers who send images directly (e.g. over WhatsApp) rather
than a PDF file. See `render_program_images` in `pdf_engine.py`, which
shares its page-building with `render_program_pdf` so the two outputs never
drift apart.

Exposed as a plain WSGI app (`app`), which Vercel's Python builder detects
and wraps automatically — no extra config beyond the `vercel.json`
`functions` entry for this file (memory/duration) is required.
"""

import json
import os
import re
import sys
import zipfile
from pathlib import Path
from io import BytesIO

from flask import Flask, jsonify, request, send_file

_HERE = Path(__file__).resolve().parent
_ROOT = _HERE.parent
sys.path.insert(0, str(_ROOT))

from pdf_engine import render_program_images, enrich_program  # noqa: E402

app = Flask(__name__)

_MACHINES_PATH = _ROOT / "data" / "machines.json"
_THUMB_DIR = _ROOT / "public" / "machines"


def _load_machines_by_id():
    with open(_MACHINES_PATH, "r") as f:
        machines = json.load(f)
    return {m["id"]: m for m in machines}


# Loaded once per warm serverless instance, reused across invocations.
_MACHINES_BY_ID = _load_machines_by_id()


@app.post("/api/generate-images")
@app.post("/")
@app.post("/<path:_unused>")
def generate_images(_unused=None):
    try:
        program = request.get_json(force=True)
        if not isinstance(program, dict):
            return jsonify({"error": "Request body must be a JSON program object"}), 400

        enriched = enrich_program(program, _MACHINES_BY_ID)
        images = render_program_images(enriched, str(_THUMB_DIR))

        buf = BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for filename, png_bytes in images:
                zf.writestr(filename, png_bytes)
        buf.seek(0)

        member_name = program.get("memberName") or "program"
        safe_name = re.sub(r"[^a-zA-Z0-9\-_]", "_", member_name)

        return send_file(
            buf,
            mimetype="application/zip",
            as_attachment=True,
            download_name=f"{safe_name}-images.zip",
        )
    except Exception as err:  # noqa: BLE001 - surface any failure to the client
        return jsonify({"error": str(err)}), 500


# Local smoke test: `python3 api/generate-images.py` runs a dev server on :8001
# (a different port from api/generate-pdf.py's :8000 — see next.config.mjs
# for the dev-only rewrite that routes each endpoint to its own dev server).
if __name__ == "__main__":
    app.run(port=int(os.environ.get("PORT", 8001)))
