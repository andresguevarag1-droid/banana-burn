import { WebOnly } from "@/components/web-only";
import { ArrowLeft } from "@/components/icons";
import type { Metadata } from "next";
import { payNowNow } from "@/lib/card-required";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { MobileMenu } from "./mobile-menu";
import { FunnelTracker } from "@/components/analytics";
import { SITE_URL } from "@/lib/env";
import { ogImage } from "./seo";
import { GLP1 } from "@/lib/copy";
import { LocaleCookie } from "@/components/locale-cookie";

/** #357: el botón de arriba. Desde el 1 dic ya no hay días gratis. */
const navCta = () => (payNowNow() ? "Empieza hoy" : "7 días gratis");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  openGraph: { siteName: "Banana Burn", locale: "es_419", type: "website", images: [ogImage("Baja grasa sin perder músculo", "Tu entrenador personal en el celular, con rutina de recomposición corporal.")] },
  twitter: { card: "summary_large_image", images: [ogImage("Baja grasa sin perder músculo", "Tu entrenador personal en el celular, con rutina de recomposición corporal.").url] },
};

const NAV = [
  ["/#como-funciona", "Cómo funciona"],
  ["/#comparar", "Comparar"],
  ["/glp1", GLP1],
  ["/#precios", "Precios"],
  ["/#faq", "Preguntas"],
] as const;


// Las páginas públicas se regeneran cada hora: las fechas de la oferta cambian solas al terminar la beta.
export const revalidate = 3600;

const LINK = "transition-colors duration-150 hover:text-ink";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* En la app solo se abren Términos y Privacidad: sin menú, precios ni registro de la web. */}
      <WebOnly app={<header className="mx-auto max-w-3xl px-4 pt-[calc(env(safe-area-inset-top)+1rem)] sm:px-6"><Link href="/app" className="tap inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted hover:text-ink"><ArrowLeft weight="bold" className="size-4" />Volver a la app</Link></header>}>
      <header className="sticky top-0 z-40 bg-paper/85 backdrop-blur-xl border-b border-line/60">
        <nav aria-label="Principal" className="mx-auto max-w-6xl h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
          <Logo compact />
          <div className="hidden lg:flex items-center gap-8 text-[15px] font-medium text-muted whitespace-nowrap">
            {NAV.map(([href, label]) => <Link key={href} href={href} className={`${LINK} inline-flex min-h-11 items-center`}>{label}</Link>)}
          </div>
          {/* "Entrar" siempre visible; bajo 400 px el logo queda solo en ícono para que todo quepa desde 320 px. */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link href="/entrar" data-cta="nav-entrar" className="btn inline-flex h-11 px-2.5 sm:px-4 text-sm sm:text-[15px] text-ink hover:bg-white/70">Entrar</Link>
            <Link href="/empezar" data-cta="nav" className="btn-primary h-11 px-3.5 sm:px-4 text-sm whitespace-nowrap max-[400px]:w-28 max-[400px]:whitespace-normal max-[400px]:px-2 max-[400px]:text-xs">{navCta()}</Link>
            <MobileMenu items={NAV} />
          </div>
        </nav>
      </header>
      </WebOnly>
      <main>{children}</main>
      <FunnelTracker view="page_view" perPath />
      <LocaleCookie locale="es-419" />
      <WebOnly>
      <footer className="mt-24 border-t border-line">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-10 flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <nav aria-label="Pie de página" className="flex flex-wrap gap-x-6 text-sm font-medium text-muted [&>a]:inline-flex [&>a]:min-h-11 [&>a]:min-w-11 [&>a]:items-center">
            <Link className={LINK} href="/entrar">Entrar</Link>
            <Link className={LINK} href="/precios">Precios</Link>
            <Link className={LINK} href="/glp1">Banana Shield</Link>
            <Link className={LINK} href="/privacidad">Privacidad</Link>
            <Link className={LINK} href="/terminos">Términos</Link>
            <Link className={LINK} href="/ayuda">Ayuda</Link>
            <a className={LINK} href="mailto:hola@bananaburn.app">hola@bananaburn.app</a>
            {/* #287: selector de idioma. */}
            <Link className={LINK} href="/en" hrefLang="en-US" lang="en-US" data-cta="idioma-en">English</Link>
          </nav>
        </div>
        <p className="mx-auto max-w-6xl px-4 sm:px-6 pb-10 text-xs text-muted text-pretty">© {new Date().getFullYear()} Atlas Solutions CR LLC, 9251 SW 13th St, Miami, FL 33174, USA. Banana Burn, hecho en Costa Rica para toda Latinoamérica. No sustituye consejo médico. LinkApp es una marca registrada en Costa Rica, usada con permiso.</p>
      </footer>
      </WebOnly>
    </>
  );
}
