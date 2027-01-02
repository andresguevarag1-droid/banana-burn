import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      // App nativa: proyectos de Xcode y Android Studio (y la web que Capacitor copia adentro).
      "android/**",
      "ios/**",
      "native/www/**",
    ],
  },
  {
    // La tarjeta de los condominios abre la app con una carga completa (<a href="/app">), a propósito.
    files: ["src/app/c/**"],
    rules: { "@next/next/no-html-link-for-pages": "off" },
  },
];

export default eslintConfig;
