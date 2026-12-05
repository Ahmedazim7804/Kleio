import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ["@wxt-dev/module-react", "wxt-module-console-forward"],
  srcDir: "src",
  vite: () => ({ plugins: [tailwindcss()] }),
  consoleForward: {
    enabled: true, // Only works in dev mode anyway
    endpoint: "/api/debug/client-logs",
    levels: ["log", "warn", "error", "info", "debug"],
    excludeEntrypoints: [], // Array of entrypoint names to exclude
    silentOnError: false,
    forwardErrors: true,
  },
  manifest: {
    permissions: [
      "tabs",
      "downloads",
      "favicon",
      "history",
      "webNavigation",
      "idle",
      "storage",
      "alarms",
      "scripting",
    ],
    host_permissions: ["<all_urls>"],
  },
});
