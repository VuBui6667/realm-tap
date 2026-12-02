import path from "node:path";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// Builds window.RT (the shadcn/ui kit) for the design canvas, which supplies React 18 itself.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: {
    alias: [
      { find: "react/jsx-runtime", replacement: path.resolve(import.meta.dirname, "src/canvas/jsx-runtime.ts") },
      { find: "react/jsx-dev-runtime", replacement: path.resolve(import.meta.dirname, "src/canvas/jsx-runtime.ts") },
      { find: "@", replacement: path.resolve(import.meta.dirname, "src") },
    ],
  },
  build: {
    outDir: "dist-canvas",
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: { entry: "src/canvas/index.ts", name: "RT", formats: ["iife"], fileName: () => "realmtap-ui.js", cssFileName: "realmtap-ui" },
    rollupOptions: {
      external: ["react", "react-dom"],
      output: { globals: { react: "React", "react-dom": "ReactDOM" } },
    },
  },
});
