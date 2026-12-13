// En el navegador, src/lib/i18n/en (todo el diccionario de inglés) se cambia por este archivo vacío (next.config.ts).
// Quien usa la app en inglés recibe su diccionario desde el servidor (LocaleProvider de ./provider.tsx); quien la usa en
// español, que es casi todo el tráfico, ya no lo descarga.
export const EN_PARTS = {} as const;
export const EN: Readonly<Record<string, string>> = {};
