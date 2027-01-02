"use client";
// Compra del plan dentro de la app nativa, con Apple o Google Play. Los precios son los que devuelve la tienda. Nunca un precio ni un enlace de la web.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, CircleNotch } from "@/components/icons";
import { appPlatform, hasNativePlugin } from "@/lib/platform";
import { PLANS, usd, type Billing, type PlanId } from "@/lib/plans";
import { STORE_MANAGE_URL, type Store } from "@/lib/store-plan";
import type { StoreOptions } from "@/lib/store-products";
import type { BuyResult, StorePlan } from "@/lib/native/purchases";
import { promoPrice } from "@/lib/trial";
import { useT } from "@/lib/i18n/client";
import { ES } from "@/lib/i18n/es";
import { rich } from "@/lib/i18n/rich";
import type { T } from "@/lib/i18n/t";

const HELP = <a href="mailto:hola@bananaburn.app" className="font-semibold text-ink underline underline-offset-2">hola@bananaburn.app</a>;
const per = (b: Billing, t: T) => t(b === "anual" ? "al año" : "al mes");

/** Cada tienda con sus palabras: dentro de una app nunca se nombra a la otra. */
export const STORE_COPY: Record<Store, Record<"late" | "noPlans" | "notFound" | "wait" | "other" | "failed" | "broke" | "mes" | "anual" | "link", string>> = {
  apple: {
    late: "Apple recibió tu compra, pero aún no la vemos aquí. No compres otra vez: espera un momento y toca Restaurar compras.",
    noPlans: "Apple no respondió con los planes. Intenta de nuevo.",
    notFound: "No encontramos un plan activo en este Apple ID.",
    wait: "Tu compra espera una aprobación. Cuando Apple la confirme, tu plan se activa solo.",
    other: "El plan de este Apple ID está en otra cuenta de Banana Burn. Entra con esa cuenta para usarlo.",
    failed: "La compra no se completó. Revisa tu internet y, si Apple te cobró, toca Restaurar compras.",
    broke: "Algo falló. Si Apple te cobró, toca Restaurar compras.",
    mes: "El plan se renueva solo cada mes y lo cobra Apple en tu Apple ID. Para que no se renueve, cancélalo al menos 24 horas antes de la fecha en {link}.",
    anual: "El plan se renueva solo cada año y lo cobra Apple en tu Apple ID. Para que no se renueve, cancélalo al menos 24 horas antes de la fecha en {link}.",
    link: "tus suscripciones de Apple",
  },
  google: {
    late: "Google Play recibió tu compra, pero aún no la vemos aquí. No compres otra vez: espera un momento y toca Restaurar compras.",
    noPlans: "Google Play no respondió con los planes. Intenta de nuevo.",
    notFound: "No encontramos un plan activo en esta cuenta de Google.",
    wait: "Tu pago está pendiente. Cuando Google Play lo confirme, tu plan se activa solo.",
    other: "El plan de esta cuenta de Google está en otra cuenta de Banana Burn. Entra con esa cuenta para usarlo.",
    failed: "La compra no se completó. Revisa tu internet y, si Google Play te cobró, toca Restaurar compras.",
    broke: "Algo falló. Si Google Play te cobró, toca Restaurar compras.",
    mes: "El plan se renueva solo cada mes y lo cobra Google Play. Para que no se renueve, cancélalo antes de la fecha en {link}.",
    anual: "El plan se renueva solo cada año y lo cobra Google Play. Para que no se renueve, cancélalo antes de la fecha en {link}.",
    link: "tus suscripciones de Google Play",
  },
};

/** Pura y probada: qué se cobra y cuándo, con las palabras que las tiendas exigen junto al botón. */
export function offerTerms(p: Pick<StorePlan, "plan" | "billing" | "price" | "currency" | "freeDays" | "returning" | "intro">, redeem: StoreOptions["redeem"], t: T = ES) {
  const half = p.billing === "mes" && (!!p.intro || (!!redeem && !p.returning));
  // Google Play da el monto del primer mes. Apple no deja leer el precio del código: el monto solo se escribe en dólares, donde se conoce. En otra moneda, el porcentaje.
  const first = p.intro ? t("tu primer mes cuesta {price}", { price: p.intro }) : p.currency === "USD" ? t("tu primer mes cuesta {price}", { price: usd(promoPrice(p.plan)) }) : t("tu primer mes va al 50 %");
  const free = p.freeDays ? `${t("{n} días gratis.", { n: p.freeDays })} ` : "";
  const line = half ? `${free}${p.freeDays ? t("Después, {what}", { what: first }) : first[0].toUpperCase() + first.slice(1)}. ${t("Desde el segundo mes, {price} al mes.", { price: p.price })}`
    : p.freeDays ? `${free}${t("Después, {what}", { what: `${p.price} ${per(p.billing, t)}` })}.` : t("{price}, desde hoy.", { price: `${p.price} ${per(p.billing, t)}` });
  return { half, line, cta: p.freeDays ? t("Empezar {n} días gratis", { n: p.freeDays }) : t("Suscribirme") };
}

type View = { s: "cargando" } | { s: "no"; retry: boolean; text?: string } | { s: "listo"; o: StoreOptions; plans: StorePlan[] };

/** `quiet`: todavía tiene acceso (sus días gratis). Si no se puede comprar, no aparece nada. */
export function NativeOffer({ quiet = false }: { quiet?: boolean }) {
  const router = useRouter();
  const t = useT();
  const [view, setView] = useState<View>({ s: "cargando" });
  const store: Store = appPlatform() === "android" ? "google" : "apple";
  const copy = STORE_COPY[store];
  const [billing, setBilling] = useState<Billing>("mes");
  const [plan, setPlan] = useState<PlanId>("completo");
  const [busy, setBusy] = useState<"compra" | "restaura" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string; other?: boolean } | null>(null);
  const working = useRef(false);

  /** Le pregunta al servidor si el plan ya quedó. `true` si abrió. */
  const confirm = useCallback(async (userId: string, silent = false) => {
    const m = await import("@/lib/native/purchases");
    for (let i = 0; i < (silent ? 1 : 3); i++) {
      if (i) await new Promise((r) => setTimeout(r, 2500));
      const r = await m.ask<{ active: boolean }>("confirmar");
      if (r.ok && r.active) { m.setPending(null); setNote({ ok: true, text: t("Listo. Tu plan ya está activo.") }); router.refresh(); return true; }
      if (r.ok && silent) return false;
    }
    if (!silent) setNote({ ok: false, text: t(copy.late) });
    return false;
  }, [router, t, copy]);

  const load = useCallback(async () => {
    if (appPlatform() === "web" || !hasNativePlugin("Purchases")) return setView({ s: "no", retry: false });
    setView({ s: "cargando" });
    try {
      const m = await import("@/lib/native/purchases");
      const o = await m.ask<StoreOptions>("opciones");
      if (!o.ok) {
        if (o.code === "ya_tiene") router.refresh();
        return setView({ s: "no", retry: o.code !== "no_disponible" && o.code !== "ya_tiene", text: o.code === "no_disponible" ? undefined : t(o.error) });
      }
      // Cerró la app a mitad de compra o venía de canjear: se revisa antes de ofrecer otra.
      if (m.pendingFor(o.userId) && (await m.catchUp(o)) === "listo" && await confirm(o.userId, true)) return setView({ s: "no", retry: false, text: t("Tu plan ya está activo") });
      const plans = await m.loadPlans(o);
      setBilling(o.half ? "mes" : "anual"); // Igual que en la web: el mensual va primero solo si su primer mes va al 50 %.
      setView(plans.length ? { s: "listo", o, plans } : { s: "no", retry: true, text: t(copy.noPlans) });
    } catch { setView({ s: "no", retry: true, text: t("No pudimos cargar los planes. Intenta de nuevo.") }); }
  }, [confirm, router, t, copy]);
  useEffect(() => { void load(); }, [load]);

  // Vuelve del canje de Apple o de un pago que quedó pendiente: se revisa sola, sin tocar nada.
  useEffect(() => {
    if (view.s !== "listo") return;
    const { o } = view;
    const back = async () => {
      if (document.visibilityState !== "visible" || working.current) return;
      const m = await import("@/lib/native/purchases");
      if (!m.pendingFor(o.userId)) return;
      working.current = true;
      try { if ((await m.catchUp(o)) === "listo") await confirm(o.userId, true); } finally { working.current = false; }
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [view, confirm]);

  async function finish(r: BuyResult, userId: string, restoring: boolean) {
    const m = await import("@/lib/native/purchases");
    if (r === "listo") {
      if (!restoring) return void (await confirm(userId));
      if (!(await confirm(userId, true))) setNote({ ok: false, text: t(copy.notFound), other: true });
      return;
    }
    if (r === "cancelado") return m.setPending(null);
    if (r === "pendiente") return setNote({ ok: true, text: t(copy.wait) });
    if (r === "otra_cuenta") { m.setPending(null); return setNote({ ok: false, text: t(copy.other), other: true }); }
    setNote({ ok: false, text: restoring ? t("No pudimos restaurar tus compras. Revisa tu internet e intenta de nuevo.") : t(copy.failed) });
  }

  async function run(kind: "compra" | "restaura", p?: StorePlan) {
    if (view.s !== "listo" || working.current) return;
    working.current = true; setBusy(kind); setNote(null);
    try {
      const m = await import("@/lib/native/purchases");
      if (kind === "restaura") return await finish(await m.restore(view.o), view.o.userId, true);
      // Otra vez, justo antes de cobrar: pudo pagar en la web o en otro teléfono hace un minuto.
      const now = await m.ask<StoreOptions>("opciones");
      if (!now.ok) { setNote({ ok: false, text: t(now.error) }); if (now.code === "ya_tiene") router.refresh(); return; }
      if (now.userId !== view.o.userId) return void load();
      // Lo que se cobra cambió desde que se mostró (usó su 50 % en la web): primero se enseña el precio nuevo.
      if (now.half !== view.o.half) { await load(); return setNote({ ok: false, text: t("El precio de tu primer mes cambió. Revísalo y confirma otra vez.") }); }
      m.setPending(now.userId);
      const url = p && offerTerms(p, now.redeem).half ? now.redeem?.[p.plan] : null;
      if (url) {
        // boot.ts lo pasa al sistema: se abre la App Store con el código ya puesto.
        window.open(url, "_blank");
        return setNote({ ok: true, text: t("Confirma en la App Store y vuelve aquí. Tu plan se activa solo.") });
      }
      if (p) await finish(await m.buy(now, p), now.userId, false);
    } catch { setNote({ ok: false, text: t(copy.broke) }); } finally { working.current = false; setBusy(null); }
  }

  if (view.s === "cargando") return quiet ? null : <section className="card grid min-h-40 place-items-center p-5" aria-label={t("Cargando los planes")}><CircleNotch weight="bold" className="size-7 animate-spin text-banana-ink motion-reduce:animate-none" aria-hidden /></section>;
  if (view.s === "no") return quiet ? null : (
    <section className="card p-5 text-center sm:p-6" aria-labelledby="oferta-app">
      <h2 id="oferta-app" className="text-lg font-extrabold text-ink">{view.text ?? t("Las compras en la app todavía no están disponibles")}</h2>
      {note && <Note {...note} />}
      <p className="mt-1 text-sm text-muted text-pretty">{rich(t("¿Necesitas ayuda? Escríbenos a {mail}."), { mail: HELP })}</p>
      {view.retry && <button type="button" onClick={() => void load()} className="btn-banana mt-4 h-12 w-full">{t("Intentar de nuevo")}</button>}
      <OtherAccount />
    </section>
  );

  const shown = view.plans.filter((p) => p.billing === billing);
  const chosen = shown.find((p) => p.plan === plan) ?? shown[0];
  const terms = chosen && offerTerms(chosen, view.o.redeem, t);
  return (
    <section className="card p-5 sm:p-6" aria-labelledby="oferta-app">
      <h2 id="oferta-app" className="text-xl font-extrabold text-ink">{t("Elige tu plan")}</h2>
      <div role="radiogroup" aria-label={t("Cada cuánto pagas")} className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-paper p-1">
        {(["mes", "anual"] as const).map((b) => <button key={b} type="button" role="radio" aria-checked={billing === b} onClick={() => setBilling(b)} className={`h-11 rounded-full text-sm font-bold ${billing === b ? "bg-ink text-white" : "text-ink"}`}>{b === "mes" ? t("Mensual") : t("Anual")}</button>)}
      </div>
      <div role="radiogroup" aria-label="Plan" className="mt-3 space-y-3">
        {PLANS.map((info) => {
          const p = shown.find((x) => x.plan === info.id);
          if (!p) return null;
          const on = chosen?.id === p.id;
          return (
            <button key={p.id} type="button" role="radio" aria-checked={on} onClick={() => setPlan(info.id)} data-plan={p.id} className={`block w-full rounded-3xl border-2 p-4 text-left ${on ? "border-ink bg-banana-soft" : "border-line bg-white"}`}>
              <span className="flex items-start justify-between gap-3">
                <span className="font-extrabold text-ink">{t(info.name)}</span>
                <CheckCircle weight={on ? "fill" : "regular"} aria-hidden className={`size-6 shrink-0 ${on ? "text-ink" : "text-line"}`} />
              </span>
              <span className="mt-1 block text-ink"><b className="text-2xl font-extrabold tabular-nums">{p.price}</b> <span className="text-sm text-muted">{per(billing, t)}</span></span>
              <span className="mt-1 block text-sm text-muted text-pretty">{t(info.tagline)}</span>
            </button>
          );
        })}
      </div>
      {chosen && terms && (
        <>
          <p className="mt-4 text-center text-sm font-semibold text-ink text-pretty" data-terminos>{terms.line}</p>
          <button type="button" disabled={!!busy} aria-busy={busy === "compra"} onClick={() => void run("compra", chosen)} data-cta="tienda-comprar" className="btn-banana mt-3 h-14 w-full">{busy === "compra" ? <><CircleNotch weight="bold" className="size-4 animate-spin" aria-hidden />{t("Un momento…")}</> : terms.cta}</button>
        </>
      )}
      <div aria-live="polite">{note && <Note {...note} />}</div>
      <p className="mt-3 text-xs text-muted text-pretty">
        {rich(t(copy[billing]), { link: <a href={STORE_MANAGE_URL[store]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{t(copy.link)}</a> })}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-5 text-sm font-semibold text-ink">
        <button type="button" disabled={!!busy} aria-busy={busy === "restaura"} onClick={() => void run("restaura")} data-cta="tienda-restaurar" className="tap inline-flex min-h-11 items-center underline underline-offset-4">{busy === "restaura" ? t("Buscando…") : t("Restaurar compras")}</button>
        <a href="/terminos" className="tap inline-flex min-h-11 items-center underline underline-offset-4">{t("Términos")}</a>
        <a href="/privacidad" className="tap inline-flex min-h-11 items-center underline underline-offset-4">{t("Privacidad")}</a>
      </div>
      {!quiet && <OtherAccount />}
    </section>
  );
}

function Note({ ok, text, other }: { ok: boolean; text: string; other?: boolean }) {
  const t = useT();
  return <div role={ok ? "status" : "alert"} className={`mt-3 rounded-2xl p-3 text-sm font-semibold text-pretty ${ok ? "bg-banana-soft text-ink" : "bg-paper text-bad"}`}>{text}{other && <a href="/entrar/unir" className="mt-1 flex min-h-11 items-center text-ink underline underline-offset-4">{t("Entrar con mi otra cuenta")}</a>}</div>;
}
/** Entró con Apple y su correo oculto, o con otro correo: su plan está en la otra cuenta. */
const OtherAccount = () => { const t = useT(); return <a href="/entrar/unir" data-cta="unir-cuenta" className="btn-ghost mt-4 h-auto min-h-12 w-full py-2 text-center">{t("Ya tengo un plan en otra cuenta")}</a>; };
