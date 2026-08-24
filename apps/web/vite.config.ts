import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: {
    alias: {
      "@linkagelab/kinematics": fileURLToPath(new URL("../../packages/kinematics/src/index.ts", import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
  },
  preview: {
    host: "0.0.0.0",
    port: 4173,
  },
  build: {
    target: "es2022",
    outDir: "dist",
    sourcemap: true,
    // The editor core and the separately lazy-loaded Three.js assembly are
    // intentionally rich local-first surfaces. Both remain below 550 kB
    // minified and are substantially smaller over the wire.
    chunkSizeWarningLimit: 550,
  },
});
