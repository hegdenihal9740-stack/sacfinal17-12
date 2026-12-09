import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    server: { entry: "server" },
    spa: {
      enabled: true,
      prerender: { outputPath: "/_shell.html" },
    },
    prerender: {
      enabled: true,
      autoStaticPathsDiscovery: true,
      crawlLinks: false,
      concurrency: 4,
      failOnError: true,
    },
  },
});
