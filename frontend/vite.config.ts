import path from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const rootDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "./src"),
    },
    dedupe: ["react", "react-dom", "react-is"],
  },
  server: {
    port: 5173,
  },
  optimizeDeps: {
    // recharts is ESM but pulls CJS-only use-sync-external-store shims.
    // Leaving those unoptimized breaks named ESM imports on chart pages
    // (fees/reports, analytics) with:
    // "does not provide an export named 'useSyncExternalStoreWithSelector'".
    // Keep react-is prebundled so recharts does not hit a bare 504 again.
    include: [
      "react-is",
      "recharts",
      "use-sync-external-store/shim",
      "use-sync-external-store/shim/with-selector",
    ],
  },
})
