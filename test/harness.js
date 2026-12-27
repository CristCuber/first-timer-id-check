// Runs the real Worker locally, with its own empty database, against the mock.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mockWca } from "./mock-wca.js";

const root = join(import.meta.dirname, "..");
const wrangler = join(root, "node_modules/.bin/wrangler");

export async function startApp({ port = 8787, wcaPort = 8790, quiet = true } = {}) {
  const store = mkdtempSync(join(tmpdir(), "first-timer-"));
  const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" };
  const d1 = (...args) => execFileSync(wrangler, ["d1", ...args, "--local", "--persist-to", store], { cwd: root, env, encoding: "utf8" });
  d1("migrations", "apply", "first-timer");
  const wca = mockWca(wcaPort);
  // Several apps can start at once. Left to itself, each would take the same
  // port for its inspector.
  const child = spawn(wrangler, ["dev", "--port", port, "--inspector-port", port + 1000, "--ip", "127.0.0.1", "--persist-to", store, "--env-file", "test/test.vars",
    "--var", `WCA_ORIGIN:http://127.0.0.1:${wcaPort}`, "--var", `DISCORD_WEBHOOK:http://127.0.0.1:${wcaPort}/discord`, "--test-scheduled", "--show-interactive-dev-session=false"],
  { cwd: root, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  let log = "";
  for (const s of [child.stdout, child.stderr]) s.on("data", (d) => { log += d; if (!quiet) process.stdout.write(d); });
  const base = `http://localhost:${port}`;
  for (let i = 0; ; i++) {
    if (await fetch(base + "/staff").then((r) => r.ok, () => false)) break;
    if (i > 120 || child.exitCode !== null) throw new Error("The app did not start:\n" + log);
    await new Promise((r) => setTimeout(r, 250));
  }
  return {
    base, wca,
    sql: (q) => d1("execute", "first-timer", "--command", q, "--json"),
    // Throws when the photo is not in the bucket.
    photo: (key) => execFileSync(wrangler, ["r2", "object", "get", `first-timer-photos/${key}`, "--local", "--persist-to", store, "--pipe"], { cwd: root, env, stdio: "pipe" }),
    putPhoto: (key) => execFileSync(wrangler, ["r2", "object", "put", `first-timer-photos/${key}`, "--local", "--persist-to", store, "--pipe"], { cwd: root, env, input: "photo", stdio: "pipe" }),
    log: () => log,
    stop() { process.kill(-child.pid); wca.close(); },
  };
}
