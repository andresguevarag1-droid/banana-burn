"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Barra de progreso arriba del panel: aparece en cuanto tocas un enlace o buscas, y se completa cuando llega la página.
 * El servidor tarda entre 0.3 y 1 s en algunas secciones; sin esto, el toque parecía no hacer nada.
 * Solo anima transform/opacity (no layout) y respeta "reducir movimiento".
 */
export function AdminNavProgress() {
  const path = usePathname();
  const search = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const start = () => {
      if (timer.current) window.clearTimeout(timer.current);
      setState("loading");
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      start();
    };
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if ((f.method || "get").toLowerCase() === "get") start();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => { document.removeEventListener("click", onClick, true); document.removeEventListener("submit", onSubmit, true); };
  }, []);

  useEffect(() => {
    setState((s) => (s === "loading" ? "done" : s));
    timer.current = window.setTimeout(() => setState("idle"), 320);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [path, search]);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] overflow-hidden print:hidden">
      <div
        className={`h-full origin-left bg-banana shadow-[0_0_10px_rgba(255,200,0,.8)] ${state === "idle" ? "opacity-0" : "opacity-100"}`}
        style={{
          transform: `scaleX(${state === "loading" ? 0.85 : state === "done" ? 1 : 0})`,
          transition: state === "loading" ? "transform 8s cubic-bezier(.08,.82,.17,1), opacity 120ms ease-out" : state === "done" ? "transform 200ms ease-out, opacity 250ms ease-out 120ms" : "none",
        }}
      />
    </div>
  );
}
