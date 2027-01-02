"use client";
import { useLocale, useT } from "@/lib/i18n/client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "@/components/icons";
import { setFollow } from "@/app/actions/community";

/** Seguir / dejar de seguir. Optimista: si el servidor falla, vuelve al estado anterior y lo dice. */
export function FollowButton({ userId, name, initial = false, refresh = false, size = "md" }: { userId: string; name?: string; initial?: boolean; refresh?: boolean; size?: "md" | "lg" }) {
  const t = useT(), locale = useLocale(); // "Seguir" ya es "Resume" en el entreno: aquí va aparte
  const [on, setOn] = useState(initial);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  function toggle() {
    const n = !on;
    setOn(n); setErr(null);
    start(async () => {
      const r = await setFollow(userId, n).catch(() => ({ ok: false, error: "Sin conexión. Intenta de nuevo." }));
      if (!r.ok) { setOn(!n); setErr(t(r.error ?? "No pudimos actualizar. Intenta de nuevo.")); }
      else if (refresh) router.refresh();
    });
  }
  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={on} aria-label={name ? t(on ? "Dejar de seguir a {name}" : "Seguir a {name}", { name }) : undefined}
        className={`group tap pressable inline-flex items-center gap-1.5 ${size === "lg" ? "h-12 px-6 text-[15px]" : "h-11 px-4 text-sm"} rounded-full font-bold ${on ? "bg-cream text-ink border border-line hover:border-bad/40 hover:text-bad" : "bg-banana text-ink shadow-[0_4px_12px_-6px_rgb(138_98_0/.45)] hover:brightness-95"}`}>
        {on ? <><Check weight="bold" className="size-4 group-hover:hidden" /><span className="group-hover:hidden">{t("Siguiendo")}</span><span className="hidden group-hover:inline">{t("Dejar de seguir")}</span></> : <><Plus weight="bold" className="size-4" />{locale === "en-US" ? "Follow" : "Seguir"}</>}
      </button>
      {err && <span role="alert" className="mt-1 max-w-48 text-right text-[11px] font-semibold text-bad">{err}</span>}
    </span>
  );
}
