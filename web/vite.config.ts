import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// base "./" keeps the build portable: it runs from any folder or static host.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { fs: { allow: [".."] } }, // the desk page reads desk/policy.json and the payout lists
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  // snap.html renders the gnomes to PNG at deploy time (scripts/gnome-snapshots.mjs).
  build: { rollupOptions: { input: { main: path.resolve(import.meta.dirname, "index.html"), snap: path.resolve(import.meta.dirname, "snap.html") } } },
});
