import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@linkagelab/kinematics": fileURLToPath(new URL("../kinematics/src/index.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
  },
});
