// Deploy step: renders every minted Sats Gnome to PNG with the web app's own 3D scene and writes
// dist/gnomes/<id>.png (1024 px) and dist/gnomes/<id>-s.png (360 px). The btcgnomes realm links to
// these, so a gnome's gnoweb page shows the same picture as the gallery.
//
// The gnomes are read from the Onyx testnet, where they are minted (the sponsor runs there), and the
// ones paid for in real bitcoin from Gno.land mainnet, into dist/gnomes/bitcoin/. If a
// chain can't be read, the pictures already published are copied instead, so a Gno.land outage
// never makes a deploy drop them.
//
//   npm run build && node scripts/gnome-snapshots.mjs
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright"

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const OUT = path.join(ROOT, "dist", "gnomes")
const PORT = 4179
const PUBLISHED = "https://vubui6667.github.io/realm-tap/gnomes"
const SETS = [
  { query: "network=onyx", dir: "" },
  { query: "network=mainnet&set=bitcoin", dir: "bitcoin/" },
]

/** Copies the published pictures (ids 1, 2, … until one is missing) into dist/gnomes/<dir>. */
async function copyPublished(dir) {
  fs.mkdirSync(path.join(OUT, dir), { recursive: true })
  let id = 1
  for (; id < 1000; id++) {
    const files = [`${id}.png`, `${id}-s.png`]
    const bodies = await Promise.all(files.map((f) => fetch(`${PUBLISHED}/${dir}${f}`).then((r) => (r.ok ? r.arrayBuffer() : null), () => null)))
    if (bodies.some((b) => !b)) break
    files.forEach((f, i) => fs.writeFileSync(path.join(OUT, dir, f), Buffer.from(bodies[i])))
  }
  console.log(`copied ${id - 1} published gnome picture(s) to dist/gnomes/${dir}`)
}

/** Renders one collection, or keeps its published pictures. */
async function renderSet(browser, { query, dir }) {
  let snaps = null
  let error = null
  try {
    const page = await browser.newPage()
    await page.goto(`http://localhost:${PORT}/snap.html?${query}`)
    await page.waitForFunction(() => window.__snaps || window.__snapError, null, { timeout: 300_000 })
    error = await page.evaluate(() => window.__snapError)
    if (!error) snaps = await page.evaluate(() => window.__snaps)
  } catch (e) {
    error = e.message
  }
  if (!snaps) {
    console.warn(`can't render the gnomes of ${query} (${error}); keeping the published pictures`)
    return copyPublished(dir)
  }
  fs.mkdirSync(path.join(OUT, dir), { recursive: true })
  const write = (file, dataUrl) => fs.writeFileSync(path.join(OUT, dir, file), Buffer.from(dataUrl.split(",")[1], "base64"))
  for (const s of snaps) {
    write(`${s.id}.png`, s.large)
    write(`${s.id}-s.png`, s.small)
  }
  console.log(`rendered ${snaps.length} gnome(s) to dist/gnomes/${dir}`)
}

const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: ROOT, stdio: "ignore" })
try {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(`http://localhost:${PORT}/snap.html`).then((r) => r.ok, () => false)
    if (ok) break
    await new Promise((r) => setTimeout(r, 500))
  }
  // A GPU when there is one (macOS: Metal); CI runners render with SwiftShader.
  const args = process.platform === "darwin"
    ? ["--use-angle=metal", "--ignore-gpu-blocklist"]
    : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  // Locally the installed Chrome; CI installs Playwright's Chromium.
  const browser = await chromium.launch({ args, channel: process.env.CI ? undefined : "chrome" })
  for (const set of SETS) await renderSet(browser, set)
  await browser.close()
} finally {
  server.kill()
}
