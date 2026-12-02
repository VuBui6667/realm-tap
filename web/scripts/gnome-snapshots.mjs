// Deploy step: renders every minted Sats Gnome to PNG with the web app's own 3D scene and writes
// dist/gnomes/<id>.png (1024 px) and dist/gnomes/<id>-s.png (360 px). The btcgnomes realm links to
// these, so a gnome's gnoweb page shows the same picture as the gallery.
//
//   npm run build && node scripts/gnome-snapshots.mjs
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { chromium } from "playwright"

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const OUT = path.join(ROOT, "dist", "gnomes")
const PORT = 4179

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
  const page = await browser.newPage()
  await page.goto(`http://localhost:${PORT}/snap.html`)
  await page.waitForFunction(() => window.__snaps || window.__snapError, null, { timeout: 300_000 })
  const error = await page.evaluate(() => window.__snapError)
  if (error) throw new Error(error)
  const snaps = await page.evaluate(() => window.__snaps)
  await browser.close()
  fs.mkdirSync(OUT, { recursive: true })
  const write = (file, dataUrl) => fs.writeFileSync(path.join(OUT, file), Buffer.from(dataUrl.split(",")[1], "base64"))
  for (const s of snaps) {
    write(`${s.id}.png`, s.large)
    write(`${s.id}-s.png`, s.small)
  }
  console.log(`rendered ${snaps.length} gnome(s) to dist/gnomes/`)
} finally {
  server.kill()
}
