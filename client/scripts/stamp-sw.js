// Stamps a build id into dist/sw.js after `vite build`.
//
// Vite copies public/ verbatim, so sw.js is identical on every deploy unless
// something rewrites it — and an identical service worker is one the browser
// treats as "no update available", which is exactly how an installed PWA ends
// up pinned to an old bundle. The id is derived from the built index.html
// (which embeds Vite's content-hashed asset filenames), so it changes when
// and only when the client output actually changed: no update prompt for a
// redeploy of unchanged code.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const distDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const swPath = path.join(distDir, "sw.js");

const source = readFileSync(swPath, "utf8");
if (!source.includes("__BUILD_ID__")) {
  console.error("[stamp-sw] __BUILD_ID__ placeholder missing from dist/sw.js — cache would never rotate.");
  process.exit(1);
}

const buildId = createHash("sha256").update(readFileSync(path.join(distDir, "index.html"))).digest("hex").slice(0, 12);
writeFileSync(swPath, source.replaceAll("__BUILD_ID__", buildId));
console.log(`[stamp-sw] service worker cache: compliment-diary-${buildId}`);
