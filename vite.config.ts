import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: "generateSW",
      registerType: "prompt",
      injectRegister: null,
      manifest: {
        name: "FitRaho",
        short_name: "FitRaho",
        start_url: "/",
        display: "standalone",
        theme_color: "#f7f7f1",
        background_color: "#f7f7f1",
        icons: [192, 512].map((size) => ({
          src: `/icon-${size}.png`,
          sizes: `${size}x${size}`,
          type: "image/png",
        })),
      },
      workbox: {
        globPatterns: [
          "index.html",
          "assets/**/*.{js,css,webp,woff2}",
          "icon-*.png",
        ],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [
          /^\/(?:api|functions)(?:\/|$)/,
          /\/[^/]+\.[^/]+$/,
        ],
        clientsClaim: true,
        skipWaiting: false,
      },
    }),
  ],
  envPrefix: [],
  test: {
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mjs"],
    coverage: {
      include: [
        "src/domain/catalogue.ts",
        "src/domain/workout.ts",
        "src/voice/client.ts",
        "src/voice/command.ts",
      ],
      reporter: ["text"],
      reportsDirectory: "test-results/vitest",
      thresholds: { branches: 90, perFile: true },
    },
  },
});
