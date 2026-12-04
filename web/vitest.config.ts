// Vitest config for the web unit tests in tests/unit: pure helpers in src/lib and the shipped call JSON in data/.
// The Playwright browser tests in tests/e2e run separately (playwright.config.ts).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node" },
});
