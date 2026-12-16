import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pkg = dirname(require.resolve("libheif-js/package.json"));
const out = fileURLToPath(new URL("../public/rundgang-das-k/vendor/", import.meta.url));
mkdirSync(out, { recursive: true });
// Unmodified local browser distribution; no CDN and no image sent outside the app.
copyFileSync(join(pkg, "libheif/libheif.js"), join(out, "libheif-1.23.7.js"));
copyFileSync(join(pkg, "libheif/LICENSE"), join(out, "libheif-notices.txt"));
copyFileSync(join(pkg, "LICENSE"), join(out, "libheif-js-license.txt"));
