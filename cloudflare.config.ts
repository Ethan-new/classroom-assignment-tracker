import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "classroom-assignment-tracker",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-11",
    compatibilityFlags: ["nodejs_compat"],
    // Only ihateeclass.com (a custom domain set in the dashboard) serves the app. Without these, a deploy turns workers.dev back on.
    workersDev: false,
    previewUrls: false,
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
    },
  }),
});
