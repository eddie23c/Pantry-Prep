/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Relative base so the build works on GitHub Pages (/Pantry-Prep/) or any other static host.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2020",
    // Two pages: the app at the site root (kept there so installed apps, printed QR codes and shared links keep working)
    // and the public landing page at /about/.
    rollupOptions: { input: { app: resolve(__dirname, "index.html"), about: resolve(__dirname, "about/index.html") } },
  },
  test: { include: ["src/**/*.test.ts", "worker/src/**/*.test.ts"] },
});
