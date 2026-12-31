import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const VENDOR_CHUNKS = {
  react: ["react", "react-dom", "react-router", "scheduler"],
  motion: ["framer-motion", "motion-dom", "motion-utils"],
  // No forced "charts" chunk: it pulled recharts into the landing page's first download. Left to automatic
  // splitting, recharts now loads only with the admin pages that draw charts.
  scanner: ["html5-qrcode"],
};

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, host: true },
  build: {
    manifest: true, // which file holds which page: read (and removed again) by scripts/prerender.mjs
    rollupOptions: {
      output: {
        // Split big vendors so the landing page loads only what it needs.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          // Poster editor libraries stay with the lazy editor chunk (react-konva would otherwise match the "react" prefix).
          if (/[\\/]node_modules[\\/](konva|react-konva|react-reconciler)[\\/]/.test(id)) return undefined;
          for (const [chunk, pkgs] of Object.entries(VENDOR_CHUNKS)) {
            if (pkgs.some((p) => id.includes(`/node_modules/${p}`) || id.includes(`\\node_modules\\${p}`))) return chunk;
          }
          return undefined;
        },
      },
    },
  },
});
