import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri ocekava pevny port 1420
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: "es2021", outDir: "dist", chunkSizeWarningLimit: 2000 },
});
