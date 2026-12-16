import { defineConfig } from "vite";

export default defineConfig({
  base: "/rhinelab/",
  build: {
    outDir: "dist",
    target: "esnext",
    assetsInlineLimit: 0,
  },
});
