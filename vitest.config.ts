import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so tests don't load the PWA plugin.
// Tests run in Node by default; component tests opt in to a DOM with
// a `// @vitest-environment jsdom` comment at the top of the file.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["src/test/setup.ts"],
  },
});
