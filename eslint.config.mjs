import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".open-next/**",
    ".wrangler/**",
    "public/rundgang-das-k/vendor/**",
    // Historische Standalone-Spielassets aus der veröffentlichten, separaten Sites-Version.
    "public/rundgang-das-k/{buehne.v19,editor,figuren.v20,grundriss.v18,haendler-v15,lokalmusik.v19,rundgang.v20,spiel.v20}.js",
  ]),
]);

export default eslintConfig;
