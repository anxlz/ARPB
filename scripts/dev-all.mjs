// Runs `next dev` and both local Flask APIs (`api/generate-pdf.py` on
// :8000, `api/generate-images.py` on :8001) together, so `npm run dev:all`
// is a single command that leaves "Generate PDF" and "Generate Images"
// working locally (see next.config.mjs for the rewrites that connect them).
// Plain Node child_process — no extra dependency like `concurrently` needed
// for something this small.
import { spawn } from "node:child_process";

const isWindows = process.platform === "win32";

function run(name, command, args, env) {
  const child = spawn(command, args, { stdio: "inherit", shell: isWindows, env: { ...process.env, ...env } });
  child.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  child.on("error", (err) => {
    console.error(`[${name}] failed to start:`, err.message);
  });
  return child;
}

const pythonCmd = process.env.PYTHON ?? (isWindows ? "python" : "python3");

const pdfApi = run("pdf-api", pythonCmd, ["api/generate-pdf.py"], { PORT: "8000" });
const imagesApi = run("images-api", pythonCmd, ["api/generate-images.py"], { PORT: "8001" });
const web = run("web", "npx", ["next", "dev"]);

function shutdown() {
  pdfApi.kill();
  imagesApi.kill();
  web.kill();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
