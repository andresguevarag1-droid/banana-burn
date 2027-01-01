"use client";

import { useT } from "@/lib/i18n/client";
import { useIsNativeApp } from "@/components/platform-provider";
import { ViewSwitch } from "@/components/view-switch";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Barbell, BookOpen, BowlFood, GraduationCap, ChartLine, Compass, CreditCard, DotsThree, Gift, HandCoins, House, Lifebuoy, Lock, Medal, PersonSimpleRun, ShieldCheck, SignOut, Sparkle, User, Users, type PhosphorIcon } from "@/components/icons";
import { BananaCoin, BananaMedal, Monkey } from "@/components/icons/brand";
import { Logo } from "./brand";
import { NotificationBell } from "./notifications/bell";
import { Sheet, SheetTitle } from "./sheet";
import { openGuide } from "./guide/guide-provider";
import { useNewsDot } from "./novedades/news-store";

/** `nutri`: sección de Entreno + Nutrición. En Entreno se ve con candado y abre la invitación a mejorar el plan. */
type Item = { href: string; label: string; icon: PhosphorIcon | typeof Monkey; hint?: string; nutri?: boolean };
const NUTRI_HINT = "Incluido en Entreno + Nutrición";

const MAIN: Item[] = [
  { href: "/app", label: "Hoy", icon: House },
  { href: "/app/entrenar", label: "Entrenar", icon: Barbell },
  { href: "/app/nutricion", label: "Comida", icon: BowlFood, hint: "Foto, calorías, recetas y menú", nutri: true },
  { href: "/app/progreso", label: "Progreso", icon: ChartLine, hint: "Peso, medidas y fotos" },
  { href: "/app/comunidad", label: "Comunidad", icon: Users, hint: "Comparte y anímate con otros" },
];
const EXTRA: Item[] = [
  { href: "/app/coach", label: "Coach Banana", icon: Monkey, hint: "Tu entrenador 24/7" },
  { href: "/app/aprende", label: "Aprende a entrenar", icon: GraduationCap, hint: "10 lecciones de 30 segundos" },
  { href: "/app/retos", label: "Programas y retos", icon: BananaMedal, hint: "Programas Premium y retos gratis" },
  { href: "/app/temporadas", label: "Temporadas", icon: Medal, hint: "Running, raquetas y cross training" },
  { href: "/app/correr", label: "Correr", icon: PersonSimpleRun, hint: "Registra tu carrera con GPS" },
  { href: "/app/niveles", label: "Niveles", icon: BananaCoin, hint: "XP, racha y recompensas" },
  { href: "/app/ejercicios", label: "Ejercicios", icon: BookOpen, hint: `Más de ${(1300).toLocaleString("es-419")} con técnica` },
  { href: "/app/glp1", label: "Banana Shield", icon: ShieldCheck, hint: "Programa para GLP-1", nutri: true },
  { href: "/app/referidos", label: "Invita y gana", icon: Gift, hint: "1 mes gratis por cada 3 amigos" },
  { href: "/app/soporte", label: "Ayuda y reportes", icon: Lifebuoy, hint: "Reporta un problema y sigue tu caso" },
  { href: "/app/novedades", label: "Novedades", icon: Sparkle, hint: "Lo nuevo en la app" },
];
/** Referidores (0051): "Mis referidos" reemplaza a "Invita y gana" (no se juntan las dos recompensas). */
const AFF_ITEM: Item = { href: "/app/afiliados", label: "Mis referidos", icon: HandCoins, hint: "Tus comisiones y tu enlace" };
const NEWS_HREF = "/app/novedades";
/** Barra inferior en móvil: Hoy, Entrenar, Coach al centro, Progreso y "Más" (lo demás, agrupado). */
const MOBILE: Item[] = [MAIN[0], MAIN[1], EXTRA[0], MAIN[3]];
/** "Más" en grupos con nombre, para encontrar las cosas sin leer una lista larga. Las rutas salen de MAIN y EXTRA. */
const GROUPS: { title: string; hrefs: string[] }[] = [
  { title: "Tu día", hrefs: ["/app/nutricion", "/app/comunidad", "/app/correr"] },
  { title: "Programas y metas", hrefs: ["/app/retos", "/app/temporadas", "/app/niveles", "/app/glp1"] },
  { title: "Aprender", hrefs: ["/app/aprende", "/app/ejercicios"] },
  { title: "Tu cuenta y ayuda", hrefs: ["/app/perfil", "/app/suscripcion", "/app/referidos", "/app/afiliados", "/app/soporte", "/app/novedades"] },
];

/** `program`: programa activo (0024). Se marca en el menú con un distintivo discreto. */
/** `news`: novedades sin ver (0036). Pone un punto "Nuevo" en Novedades y en "Más". */
/** `coachName`: la coach del programa activo (Coach Platanita) reemplaza a Coach Banana en el menú mientras dura. */
export function AppNav({ name, staff, nutrition, program = null, news = null, coachName = null, affiliate = false, sport = false }: { affiliate?: boolean; /** Ya tiene un Modo deporte: en la app el menú solo lo muestra a quien lo tiene (no se vende ahí). */ sport?: boolean; name: string; staff: boolean; nutrition: boolean; program?: { slug: string; title: string; mode?: string | null } | null; news?: { latestId: string | null; unseen: boolean; persisted: boolean } | null; coachName?: string | null }) {
  const path = usePathname();
  const t = useT();
  const native = useIsNativeApp();
  // En la app: sin panel, sin "Mis referidos" (pagos de comisiones, solo web) y sin ofrecer el Modo deporte.
  const extra = native ? EXTRA.filter((i) => (sport || i.href !== "/app/temporadas") && !(affiliate && i.href === "/app/referidos")).map((i) => (i.href === "/app/retos" ? { ...i, hint: "Hábitos con check-in y racha" } : i))
    : affiliate ? EXTRA.map((i) => (i.href === "/app/referidos" ? AFF_ITEM : i)) : EXTRA;
  const label = (i: Item) => (coachName && i.href === "/app/coach" ? coachName : t(i.label));
  const newsDot = useNewsDot(news);
  const newMark = (i: Item) => (newsDot && i.href === NEWS_HREF ? <span className="ml-auto rounded-full bg-banana px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-ink">{t("Nuevo")}<span className="sr-only"> ({t("hay novedades sin ver")})</span></span> : null);
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [path]);
  const active = (h: string) => (h === "/app" ? path === "/app" : path.startsWith(h));
  const inMore = ![...MOBILE].some((i) => active(i.href)) && path !== "/app";
  const locked = (i: Item) => Boolean(i.nutri) && !nutrition;
  const lockMark = (i: Item) => (locked(i) ? <><Lock weight="bold" aria-hidden className="ml-auto size-4 shrink-0 opacity-70" /><span className="sr-only"> ({t(NUTRI_HINT)})</span></> : null);
  const sideLink = (on: boolean) => `pressable flex items-center gap-3 rounded-2xl px-3 h-11 font-semibold ${on ? "bg-ink text-white" : "text-muted hover:bg-white hover:text-ink"}`;

  return (
    <>
      {/* Móvil: encabezado con la campana en todas las secciones (Hoy ya tiene la suya en su encabezado). */}
      {path !== "/app" && (
        <header className="lg:hidden flex items-center justify-between px-4 pt-3 -mb-3">
          <Logo href="/app" />
          <NotificationBell />
        </header>
      )}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 z-30 w-64 flex-col border-r border-line bg-cream/80 backdrop-blur px-4 py-6">
        <div className="px-2 flex items-center justify-between"><Logo href="/app" /><NotificationBell side="start" /></div>
        {program && (
          <Link href={`/app/retos/${program.slug}/progreso`} className="pressable mt-6 flex items-center gap-2.5 rounded-2xl bg-ink px-3 py-2.5 text-white hover:bg-black">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-[var(--program,var(--color-banana))]" />
            <span className="min-w-0"><span className="block text-[10px] font-extrabold uppercase tracking-[.12em] text-banana">{t(program.mode ?? "Programa activo")}</span><span className="block truncate text-sm font-bold">{t(program.title)}</span></span>
          </Link>
        )}
        {/* En pantallas de 768-800 px de alto el menú no cabe y se desplaza: el desvanecido al pie avisa que sigue (antes
            el último ítem quedaba cortado a la mitad, como roto). */}
        <nav aria-label={t("Menú principal")} className={`${program ? "mt-4" : "mt-8"} -mx-2 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-2 pt-2 pb-6 [mask-image:linear-gradient(to_bottom,#000_calc(100%-1.5rem),transparent)]`}>
          {MAIN.map((it) => { const { href, icon: Icon } = it; return (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={sideLink(active(href))}>
              <Icon className="size-5" weight={active(href) ? "fill" : "duotone"} />{label(it)}{lockMark(it)}
            </Link>
          ); })}
          <div className="my-3 border-t border-line" />
          {extra.map((it) => { const { href, icon: Icon } = it; return (
            <Link key={href} href={href} aria-current={active(href) ? "page" : undefined} className={sideLink(active(href))}>
              <Icon className="size-5" weight={active(href) ? "fill" : "duotone"} />{label(it)}{lockMark(it)}{newMark(it)}
            </Link>
          ); })}
        </nav>
        {staff && !native && <ViewSwitch current="usuario" compact className="mt-3 shrink-0" />}
        <div className="mt-3 shrink-0 flex items-center gap-1 rounded-2xl bg-white border border-line p-2">
          {/* Espacios justos para que el nombre se lea entero junto a los dos botones (antes quedaba en "Andr…"). */}
          <Link href="/app/perfil" title={name} className="pressable -my-1 flex min-h-11 flex-1 min-w-0 items-center gap-2.5 rounded-xl pl-1"><span className="grid place-items-center size-9 shrink-0 rounded-xl bg-banana font-bold text-ink">{name[0]?.toUpperCase()}</span>
          <span className="flex-1 truncate font-semibold text-ink">{name}</span></Link>
          {/* Guía de la app: botón compacto para no alargar el menú lateral */}
          <button type="button" onClick={openGuide} aria-haspopup="dialog" aria-label={t("Guía de la app")} title={t("Guía de la app")} className="tap pressable grid place-items-center size-9 rounded-full text-muted hover:bg-cream hover:text-ink"><Compass className="size-5" weight="duotone" aria-hidden /></button>
          <form action="/auth/salir" method="post"><button className="tap pressable grid place-items-center size-9 rounded-full text-muted hover:bg-cream hover:text-ink" aria-label={t("Cerrar sesión")}><SignOut className="size-4" weight="bold" /></button></form>
        </div>
      </aside>

      <nav aria-label={t("Secciones")} className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-white/90 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {MOBILE.map(({ href, label, icon: Icon }, i) => {
            const on = active(href);
            if (i === 2) return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} className="pressable flex flex-col items-center gap-1 pt-1 pb-2.5 text-xs font-bold text-ink">
                <span className={`-mt-5 grid place-items-center size-14 rounded-2xl shadow-lift ring-4 ring-white transition ${on ? "bg-banana text-ink" : "bg-ink text-banana"}`}><Icon className="size-8" weight="duotone" /></span>Coach
              </Link>
            );
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} className={`pressable flex flex-col items-center gap-1 py-2.5 text-xs font-bold ${on ? "text-ink" : "text-muted"}`}>
                <span className={`relative grid place-items-center h-8 w-12 rounded-full transition ${on ? "bg-banana" : ""}`}><Icon className="size-5" weight={on ? "fill" : "duotone"} />
                  {program && href === "/app/entrenar" && <span aria-hidden className="absolute right-2 top-0.5 size-2 rounded-full bg-ember ring-2 ring-white" />}
                </span>{t(label)}{program && href === "/app/entrenar" && <span className="sr-only"> ({t("programa activo: {title}", { title: t(program.title) })})</span>}
              </Link>
            );
          })}
          <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} aria-controls={more ? "menu-mas" : undefined} className={`pressable flex flex-col items-center gap-1 py-2.5 text-xs font-bold ${inMore ? "text-ink" : "text-muted"}`}>
            <span className={`relative grid place-items-center h-8 w-12 rounded-full transition ${inMore ? "bg-banana" : ""}`}><DotsThree className="size-6" weight="bold" />
              {newsDot && <span aria-hidden className="absolute right-2 top-0.5 size-2 rounded-full bg-ember ring-2 ring-white" />}
            </span>{t("Más")}{newsDot && <span className="sr-only"> ({t("hay novedades sin ver")})</span>}
          </button>
        </div>
      </nav>

      <Sheet id="menu-mas" open={more} onClose={() => setMore(false)} className="px-5">
        <SheetTitle className="text-xl font-extrabold text-ink">{t("Todo Banana Burn")}</SheetTitle>
        {(() => {
          const all: Item[] = [...MAIN, ...extra, AFF_ITEM, { href: "/app/perfil", label: "Perfil", icon: User, hint: "Tus datos, avisos y cuenta" }, { href: "/app/suscripcion", label: "Mi plan", icon: CreditCard, hint: native ? "Tu plan y cómo cancelarlo" : "Plan, tarjeta y recibos" }];
          const shown = new Set(extra.map((i) => i.href).concat(MAIN.map((i) => i.href), ["/app/perfil", "/app/suscripcion"]));
          const tile = (it: Item) => { const { href, icon: Icon } = it; const hint = locked(it) ? t(NUTRI_HINT) : program && href === "/app/retos" ? t("Programa activo: {title}", { title: t(program.title) }) : it.hint && t(it.hint); return (
            <li key={href}>
              <Link href={href} aria-current={active(href) ? "page" : undefined} className={`pressable flex h-full min-h-[4.5rem] flex-col gap-1.5 rounded-2xl p-3.5 ${active(href) ? "bg-ink text-white" : "bg-white border border-line/70 text-ink hover:bg-banana-soft"}`}>
                <span className="flex items-center justify-between gap-2"><Icon className={`size-6 ${active(href) ? "text-banana" : "text-banana-ink"}`} weight="duotone" />{locked(it) && <Lock weight="bold" aria-hidden className="size-4 opacity-70" />}{newMark(it)}</span>
                <span className="font-extrabold leading-tight">{label(it)}</span>
                {hint && <span className={`text-[13px] leading-snug ${active(href) ? "text-white/75" : "text-muted"}`}>{hint}</span>}
              </Link>
            </li>
          ); };
          return GROUPS.map((g) => {
            const items = g.hrefs.filter((h) => shown.has(h)).map((h) => all.find((i) => i.href === h)!).filter(Boolean);
            if (!items.length) return null;
            return (
              <section key={g.title} className="mt-4 first:mt-3" aria-labelledby={`mas-${g.title}`}>
                <h3 id={`mas-${g.title}`} className="mb-2 text-sm font-bold text-muted">{t(g.title)}</h3>
                <ul className="grid grid-cols-2 gap-2">
                  {items.map(tile)}
                  {g.title === "Aprender" && (
                    <li>
                      {/* La hoja se cierra primero (200 ms) y luego se abre la guía: así no se pisan el bloqueo de scroll ni el foco. */}
                      <button type="button" aria-haspopup="dialog" onClick={() => { setMore(false); setTimeout(openGuide, 220); }} className="pressable flex h-full min-h-[4.5rem] w-full flex-col gap-1.5 rounded-2xl border border-line/70 bg-white p-3.5 text-left text-ink hover:bg-banana-soft">
                        <Compass className="size-6 text-banana-ink" weight="duotone" aria-hidden />
                        <span className="font-extrabold leading-tight">{t("Guía de la app")}</span>
                        <span className="text-[13px] leading-snug text-muted">{t("Cómo usar Banana Burn")}</span>
                      </button>
                    </li>
                  )}
                </ul>
              </section>
            );
          });
        })()}
        {staff && !native && <div className="mt-4"><p className="mb-2 text-xs font-bold text-muted">Eres parte del equipo</p><ViewSwitch current="usuario" /></div>}
        <form action="/auth/salir" method="post" className="mt-4"><button className="btn-ghost w-full"><SignOut className="size-5" weight="bold" />{t("Cerrar sesión")}</button></form>
      </Sheet>
    </>
  );
}
