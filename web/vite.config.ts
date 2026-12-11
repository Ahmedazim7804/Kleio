import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const API_TARGET = "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      "/health": API_TARGET,
      "/auth": API_TARGET,
      "/sync": API_TARGET,
      "/visits": API_TARGET,
      "/trails": API_TARGET,
      "/timeline": API_TARGET,
      "/stats": API_TARGET,
      "/settings": API_TARGET,
    },
  },
});
