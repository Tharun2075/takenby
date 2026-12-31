/** A real browser, driven over its own protocol. For tests that are skipped where none is installed. */
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, globSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

export const found = [process.env.CHROMIUM ?? "", ...globSync(join(homedir(), ".cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell")), "/usr/bin/chromium", "/usr/bin/google-chrome"].find((path) => path && existsSync(path));
export const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

export interface Page { js: (expression: string) => Promise<any>; press: (x: number, y: number, count: number) => Promise<void>; open: (address: string, width: number, dark?: boolean) => Promise<void>; send: (method: string, params?: object) => Promise<any>; close: () => Promise<void> }
export async function browser(): Promise<Page> {
  const folder = mkdtempSync(join(tmpdir(), "takenby-"));
  const chrome: ChildProcess = spawn(found!, ["--headless", "--no-sandbox", "--remote-debugging-port=0", `--user-data-dir=${folder}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const gone = new Promise((done) => chrome.once("exit", done));
  const at = await new Promise<string>((done, failed) => {
    let said = "";
    chrome.stderr!.on("data", (part) => { said += part; const port = /127\.0\.0\.1:(\d+)/.exec(said)?.[1]; if (port) done(port); });
    chrome.once("exit", () => failed(new Error(said)));
  });
  const pages = (await (await fetch(`http://127.0.0.1:${at}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const socket = new WebSocket(pages.find((p) => p.type === "page")!.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done));
  const waiting = new Map<number, (result: any) => void>();
  socket.addEventListener("message", ({ data }) => { const { id, result } = JSON.parse(String(data)); waiting.get(id)?.(result); });
  let last = 0;
  const send = (method: string, params: object = {}) => new Promise<any>((done) => { waiting.set(++last, done); socket.send(JSON.stringify({ id: last, method, params })); });
  await send("Page.enable");
  return {
    js: async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value,
    press: async (x, y, clickCount) => { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount }); },
    send,
    open: async (url, width, dark = false) => {
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
      await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
      await send("Page.navigate", { url });
    },
    close: async () => { socket.close(); chrome.kill(); await gone; rmSync(folder, { recursive: true, force: true }); },
  };
}
