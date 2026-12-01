import { defineConfig } from "vitest/config";

// GitHub Pages: https://progh2.github.io/exam-wifi-log/
export default defineConfig({
  base: "/exam-wifi-log/",
  server: { host: "0.0.0.0", port: 5173 },
  preview: { host: "0.0.0.0", port: 4173 },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
