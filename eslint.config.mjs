import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";
export default defineConfig([
  ...nextVitals,
  ...tseslint.configs.recommended,
  {
    settings: { next: { rootDir: "apps/web/" } },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
  globalIgnores([
    "**/.next/**",
    "**/.next-production/**",
    "node_modules/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);
