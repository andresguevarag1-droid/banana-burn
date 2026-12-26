"use client";
// Recorrido (recorrido.ts): cada pantalla, el tiempo que de verdad la tuvo a la vista, cuánto bajó, los toques y las salidas a
// otra app. Un solo componente en el layout raíz. Nunca toca Meta ni bloquea nada.
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/components/analytics";
import { cleanPath, isTracked, sourceOf, tapOf } from "@/lib/recorrido";

/** ¿Es una respuesta (radio, casilla, botón que queda marcado)? De esas no se guarda cuál fue. */
const isOption = (el: Element) => el.matches("[aria-pressed],[aria-checked],[role=radio],[role=checkbox],[role=option],[aria-current],label") || !!el.closest("[role=radiogroup],[role=listbox],fieldset,[role=group],[data-privado]");

export function RecorridoTracker() {
  const path = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (!isTracked(path)) return;
    const clean = cleanPath(path);
    let from = document.visibilityState === "visible" ? Date.now() : 0, seen = 0, deep = 0, awayAt = 0;
    track("screen_view", { path: clean, ...(first.current ? sourceOf(location.search, document.referrer) : {}) });
    first.current = false;
    const add = () => { if (from) { seen += Date.now() - from; from = 0; } };
    const leave = (away: boolean) => { add(); if (seen < 300 && !away) return; track("screen_leave", { path: clean, secs: Math.min(86_400, Math.round(seen / 1000)), deep, ...(away ? { away: true } : {}) }); seen = 0; };
    const onVis = () => {
      if (document.visibilityState === "hidden") { if (!awayAt) { awayAt = Date.now(); leave(true); } return; }
      from = Date.now();
      if (awayAt) { const secs = Math.round((Date.now() - awayAt) / 1000); awayAt = 0; if (secs >= 3) track("screen_back", { path: clean, secs: Math.min(604_800, secs) }); }
    };
    let t = 0;
    const onScroll = () => { if (t) return; t = window.setTimeout(() => { t = 0; const h = document.documentElement.scrollHeight - innerHeight; if (h > 40) deep = Math.max(deep, Math.min(100, Math.round((scrollY / h) * 100))); }, 400); };
    let lastTap = "", lastAt = 0;
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("a[href],button,[role=button],[role=tab],[role=radio],[role=checkbox],[role=switch],summary,label");
      if (!el || el.closest("[data-cta]")) return; // esos ya cuentan como cta_click
      const what = tapOf({ tag: el.tagName, text: el.textContent ?? "", aria: el.getAttribute("aria-label"), href: el.getAttribute("href"), option: isOption(el) }, clean);
      if (!what || (what === lastTap && Date.now() - lastAt < 700)) return; // un label y su casilla mandan dos clics
      lastTap = what; lastAt = Date.now();
      track("tap", { path: clean, el: what });
    };
    const onHide = () => { if (!awayAt) { awayAt = Date.now(); leave(true); } };
    document.addEventListener("visibilitychange", onVis); addEventListener("pagehide", onHide); addEventListener("scroll", onScroll, { passive: true }); document.addEventListener("click", onClick, { capture: true, passive: true });
    return () => {
      clearTimeout(t); if (!awayAt) leave(false);
      document.removeEventListener("visibilitychange", onVis); removeEventListener("pagehide", onHide); removeEventListener("scroll", onScroll); document.removeEventListener("click", onClick, { capture: true });
    };
  }, [path]);
  return null;
}
