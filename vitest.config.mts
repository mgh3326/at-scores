import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { maxWorkers: 2, unstubEnvs: true, unstubGlobals: true },
});
