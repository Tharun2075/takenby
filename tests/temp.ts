/** A folder of a test's own, gone when that test ends, also when it fails. One made outside a test goes with its file. */
import { chmodSync, cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { fileURLToPath } from "node:url";

const made = new Set<string>();
function remove(folder: string): void {
  try { chmodSync(folder, 0o700); } catch { /* it is gone already */ }
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}
// Something that was still running may have written into it again, and a test that was broken off has no end.
process.once("exit", () => made.forEach(remove));
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => process.exit(1));

export function ownFolder(prefix = "takenby-"): string {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  made.add(folder);
  after(() => remove(folder));
  return folder;
}
export const ownFile = (name = "credits.json"): string => join(ownFolder(), name);
/** The app in a folder of its own, because it keeps its answers and its count beside its code. */
export function ownCopy(prefix?: string): string {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const folder = ownFolder(prefix);
  for (const part of ["src", "web", "runs", "package.json"]) cpSync(join(root, part), join(folder, part), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(folder, "node_modules"));
  return folder;
}
/** The system gives ports from 32768 on to the other tests, which run at the same time. So this one is taken from below. */
export const freePort = async (): Promise<number> => {
  for (;;) {
    const port = 12_000 + Math.floor(Math.random() * 18_000);
    const server = createServer();
    const free = await new Promise<boolean>((done) => { server.once("error", () => done(false)).listen(port, () => done(true)); });
    if (free) await new Promise((done) => server.close(done));
    if (free) return port;
  }
};
