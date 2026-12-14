"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LinkPending } from "./link-pending";
import { BookOpen, CreditCard, IdentificationCard, Medal, SquaresFour as LayoutDashboard, Scroll as ScrollText, ShieldWarning as ShieldAlert, Users, Lifebuoy, Heartbeat, HandCoins, Buildings, Bell, Star, ChartLine, DotsThree, X } from "@/components/icons";

const ICONS = { resumen: LayoutDashboard, usuarios: Users, pagos: CreditCard, contenido: BookOpen, retos: Medal, comunidad: ShieldAlert, verificaciones: IdentificationCard, soporte: Lifebuoy, auditoria: ScrollText, salud: Heartbeat, referidores: HandCoins, condominios: Buildings, avisos: Bell, testimonios: Star, embudo: ChartLine } as const;
export type NavItem = { key: keyof typeof ICONS; href: string; label: string; badge?: number };

const isActive = (path: string, href: string) => (href === "/admin" ? path === "/admin" : path === href || path.startsWith(href + "/"));

/** Contador de pendientes: número tabular, sin punto decorativo; el texto accesible dice qué cuenta. */
function Count({ n, inverted }: { n: number; inverted?: boolean }) {
  return (
    <span className={`ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${inverted ? "bg-banana text-ink" : "bg-ember text-ink"}`}>
      {n}<span className="sr-only"> pendientes</span>
    </span>
  );
}

export function AdminSidebarNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Secciones del panel" className="-mx-1 mt-6 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-1">
      <ul className="space-y-0.5 text-sm">
        {items.map(({ key, href, label, badge }) => {
          const Icon = ICONS[key];
          const active = isActive(path, href);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center gap-3 rounded-xl px-3 font-semibold outline-none transition-colors duration-150 focus-visible:ring-4 focus-visible:ring-banana/50 ${active ? "bg-banana text-ink shadow-[0_6px_18px_-8px_rgba(255,200,0,.7)]" : "text-white/60 hover:bg-white/[.06] hover:text-white"}`}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {label}
                <LinkPending className={badge ? "" : "ml-auto"} />
                {!!badge && <Count n={badge} inverted={active} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Navegación móvil: tira horizontal desplazable; la sección activa siempre queda a la vista (sin animar el desplazamiento). */
export function AdminTabsNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  }, [path]);
  return (
    <nav ref={ref} aria-label="Secciones del panel" className="-mx-4 scroll-px-4 overflow-x-auto px-4 md:hidden">
      <ul className="flex w-max gap-1 pb-2 text-sm">
        {items.map(({ key, href, label, badge }) => {
          const Icon = ICONS[key];
          const active = isActive(path, href);
          return (
            <li key={key}>
              <Link href={href} aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 font-semibold outline-none transition-colors duration-150 focus-visible:ring-4 focus-visible:ring-banana/50 ${active ? "bg-ink text-white" : "text-muted hover:bg-paper hover:text-ink"}`}>
                <Icon className="size-4" aria-hidden />{label}{!!badge && <Count n={badge} inverted={active} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Secciones que van fijas en la barra inferior del teléfono (el resto vive en "Más"). */
const PRIMARY = ["resumen", "usuarios", "soporte", "pagos"] as const;

/**
 * Barra inferior en el teléfono, como una app: las 4 secciones más usadas al alcance del pulgar y "Más" abre una hoja
 * con todas las demás. Se usa decenas de veces al día: sin animaciones salvo la hoja (ease-out, 220 ms).
 */
export function AdminBottomNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open]);
  const primary = items.filter((i) => (PRIMARY as readonly string[]).includes(i.key));
  const rest = items.filter((i) => !(PRIMARY as readonly string[]).includes(i.key));
  const restActive = rest.some((i) => isActive(path, i.href));
  const restBadge = rest.reduce((a, i) => a + (i.badge ?? 0), 0);
  const tab = "relative flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-bold outline-none transition-[color,transform] duration-150 ease-out active:scale-[.96] focus-visible:ring-4 focus-visible:ring-banana/50";
  return (
    <>
      <nav aria-label="Secciones del panel" className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),10px)] md:hidden print:hidden">
        <ul className="mx-auto flex max-w-md items-stretch gap-1 rounded-[22px] bg-ink/95 p-1.5 shadow-[0_18px_40px_-14px_rgba(20,15,0,.55)] ring-1 ring-white/10 backdrop-blur-xl">
          {primary.map(({ key, href, label, badge }) => {
            const Icon = ICONS[key];
            const active = isActive(path, href);
            return (
              <li key={key} className="flex min-w-0 flex-1">
                <Link href={href} aria-current={active ? "page" : undefined} className={`${tab} ${active ? "bg-banana text-ink" : "text-white/65 hover:text-white"}`}>
                  <Icon weight={active ? "fill" : "duotone"} className="size-[22px]" aria-hidden />
                  <span className="max-w-full truncate px-1">{label}</span>
                  <LinkPending className="absolute bottom-1" />
                  {!!badge && <span className="absolute right-2 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[10px] font-extrabold text-ink tabular-nums">{badge}<span className="sr-only"> pendientes</span></span>}
                </Link>
              </li>
            );
          })}
          {rest.length > 0 && (
            <li className="flex min-w-0 flex-1">
              <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} className={`${tab} ${restActive ? "bg-banana text-ink" : "text-white/65 hover:text-white"}`}>
                <DotsThree weight="bold" className="size-[22px]" aria-hidden />
                <span>Más</span>
                {restBadge > 0 && <span className="absolute right-2 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-ember px-1 text-[10px] font-extrabold text-ink tabular-nums">{restBadge}<span className="sr-only"> pendientes</span></span>}
              </button>
            </li>
          )}
        </ul>
      </nav>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Todas las secciones">
          <button type="button" aria-label="Cerrar" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] [animation:bb-fade_.2s_ease-out]" />
          <div className="absolute inset-x-0 bottom-0 rounded-t-[28px] bg-[#FFFDF6] px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 shadow-[0_-20px_50px_-20px_rgba(20,15,0,.45)] [animation:bb-sheet_.22s_cubic-bezier(.23,1,.32,1)]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" aria-hidden />
            <div className="mb-3 flex items-center justify-between px-1">
              <p className="text-lg font-extrabold tracking-tight text-ink">Todas las secciones</p>
              <button type="button" onClick={() => setOpen(false)} className="grid size-11 place-items-center rounded-full bg-paper text-ink outline-none active:scale-[.96] focus-visible:ring-4 focus-visible:ring-banana/50" aria-label="Cerrar"><X weight="bold" className="size-4" aria-hidden /></button>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {items.map(({ key, href, label, badge }) => {
                const Icon = ICONS[key];
                const active = isActive(path, href);
                return (
                  <li key={key}>
                    <Link href={href} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)}
                      className={`relative flex h-[88px] flex-col items-center justify-center gap-1.5 rounded-2xl border text-center text-xs font-bold outline-none transition-[background-color,transform] duration-150 ease-out active:scale-[.97] focus-visible:ring-4 focus-visible:ring-banana/50 ${active ? "border-ink bg-ink text-white" : "border-line bg-white text-ink"}`}>
                      <span className={`grid size-9 place-items-center rounded-xl ${active ? "bg-banana text-ink" : "bg-banana-soft text-ink"}`}><Icon weight="duotone" className="size-5" aria-hidden /></span>
                      <span className="max-w-full truncate px-1">{label}</span>
                      {!!badge && <span className="absolute right-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-extrabold text-ink tabular-nums">{badge}<span className="sr-only"> pendientes</span></span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
