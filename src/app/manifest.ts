import type { MetadataRoute } from "next";

/** Damit sich die App aufs Handy legen lässt (und Mitteilungen auf dem iPhone möglich sind). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tracacon App",
    short_name: "Tracacon",
    description: "Die Community-App der Tracacon Trade Card Conventions. Trading · Dealing · Connecting.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // Links zur App landen, wo das Gerät es unterstützt (Chrome am Computer, teils Android), in der
    // installierten App und dort im schon offenen Fenster. Das iPhone öffnet Links immer in Safari.
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    // Damit Chrome auf Android der Seite /app verraten kann, dass die App schon installiert ist
    // (navigator.getInstalledRelatedApps). Auf dem iPhone gibt es das nicht.
    related_applications: [{ platform: "webapp", url: "https://tracacon-app.sm-f98.workers.dev/manifest.webmanifest" }],
    background_color: "#fbf8f3",
    theme_color: "#000000",
    lang: "de",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
