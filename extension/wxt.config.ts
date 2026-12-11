import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  modules: ["@wxt-dev/module-react", "wxt-module-console-forward"],
  srcDir: "src",
  vite: () => ({ plugins: [tailwindcss()] }),
  consoleForward: {
    enabled: true,
    endpoint: "/api/debug/client-logs",
    levels: ["log", "warn", "error", "info", "debug"],
    excludeEntrypoints: [],
    silentOnError: false,
    forwardErrors: true,
  },
  manifest: ({ browser }) => ({
    ...(browser === "firefox" && {
      browser_specific_settings: {
        gecko: {
          id: "kleio@tehoy",
          data_collection_permissions: {
            required: ["browsingActivity", "websiteContent"],
          },
        },
      },
    }),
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
  }),
});
