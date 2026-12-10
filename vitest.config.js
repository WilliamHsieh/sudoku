import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";

export default defineConfig({
  plugins: [svelte()],
  test: {
    include: ["src/**/*.test.js", "favicon/**/*.test.js", "scripts/**/*.test.js"],
    environment: "node",
  },
});
