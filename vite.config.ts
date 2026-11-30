/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { LEGAL_FILES, legalPageHtml } from "./src/legalPages";

/** Writes privacy.html, terms.html and accessibility.html from src/legal.ts, so stores and councils get plain links. */
function legalPages(): Plugin {
  return {
    name: "legal-pages",
    generateBundle() {
      for (const [page, fileName] of Object.entries(LEGAL_FILES)) {
        this.emitFile({ type: "asset", fileName, source: legalPageHtml(page as keyof typeof LEGAL_FILES) });
      }
    },
  };
}

// Relative base so the build works on GitHub Pages (/Pantry-Prep/) or any other static host.
export default defineConfig({
  base: "./",
  plugins: [react(), legalPages()],
  build: { target: "es2020" },
  test: { include: ["src/**/*.test.ts", "worker/src/**/*.test.ts"] },
});
