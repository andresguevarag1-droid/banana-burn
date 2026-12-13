// Proveedor de idioma para las páginas (componente de servidor). Al navegador solo le manda el diccionario de inglés cuando
// la persona usa la app en inglés: en español no se descarga (ver ./en/client-stub.ts y next.config.ts).
import { LocaleProvider as ClientLocaleProvider } from "./client";
import { EN } from "./en";
import type { Locale, Units } from "./locale";

export function LocaleProvider({ locale, units, children }: { locale: Locale; units?: Units; children: React.ReactNode }) {
  return <ClientLocaleProvider locale={locale} units={units} dict={locale === "en-US" ? EN : undefined}>{children}</ClientLocaleProvider>;
}
