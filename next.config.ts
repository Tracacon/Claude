import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Cache Components bleibt vorerst aus: fast jede Seite hängt an der Anmeldung,
  // und das klassische Rendering ist mit dem Cloudflare-Adapter am besten erprobt.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  // Fotos für den Kartenscanner: Karte (höchstens ca. 2 MB) plus Nahaufnahme des unteren Rands (ca. 1 MB)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
          // Nur verschlüsselt (https) verbinden, ein Jahr lang merken
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          // Nicht in fremde Seiten einbetten, keine Plugins, Formulare nur an die App selbst
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        ],
      },
      {
        // Hintergrund-Dienst für Mitteilungen: immer die neueste Fassung laden
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
