import { defineConfig } from "vite";

// Production assets ship inside the Tauri binary, so keep minification
// explicit instead of relying on Vite defaults changing between versions.
export default defineConfig({
  build: {
    minify: "esbuild",
    cssMinify: "esbuild",
    sourcemap: false,
    reportCompressedSize: false,
  },
});
