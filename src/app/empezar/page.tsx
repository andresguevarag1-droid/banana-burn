import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { INTENT_COOKIE, decodeIntent, parseIntent } from "@/lib/checkout-intent";
import { Wizard } from "@/app/bienvenida/wizard";
import { parseBand } from "@/app/bienvenida/edad";
import type { Goal } from "@/app/bienvenida/goal";
import { FunnelTracker } from "@/components/analytics";
import { getPrefs } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/provider";
import { tr } from "@/lib/i18n/t";
import { money } from "@/lib/copy";
import { promoPrice } from "@/lib/trial";
import { payNowNow } from "@/lib/card-required";
import { GUARANTEE_DAYS } from "@/lib/garantia";
import { weeklyWorkouts } from "@/lib/shared-cache";
import { proofCount } from "@/lib/prueba-social";
import { adPromise } from "@/lib/promesa-anuncio";
import { detectInstallEnv, inAppOpenIn } from "@/lib/install-env";
import { registroSinClave } from "@/lib/registro-sin-clave";
import { SOCIO_COOKIE, socioOf, trialSocio } from "@/lib/socios";

// #358: plan antes del correo. Las 7 preguntas de la bienvenida sin cuenta; al final el plan listo y recién ahí el registro.
// Las respuestas se quedan en el navegador (plan-borrador.ts) hasta que la bienvenida las guarda con la cuenta ya creada.
export const metadata = { title: "Crea tu plan", robots: { index: false, follow: true } };
export const dynamic = "force-dynamic";

const GOALS: Goal[] = ["grasa", "recomp", "fuerza"];

export default async function Empezar({ searchParams }: { searchParams: Promise<{ objetivo?: string; programa?: string; plan?: string; pago?: string; utm_source?: string; utm_campaign?: string; paso?: string } & Record<string, string | undefined>> }) {
  const v = isSupabaseConfigured ? await getViewer() : null;
  // Con cuenta ya no hace falta el borrador: la bienvenida de siempre (o la app si ya terminó).
  if (v && !v.demo) redirect(v.onboarded ? "/app" : "/bienvenida");
  const sp = await searchParams;
  const jar = await cookies();
  const g = sp.objetivo ?? jar.get("bb_objetivo")?.value;
  const initialGoal = GOALS.includes(g as Goal) ? (g as Goal) : null;
  const glp1 = (sp.programa ?? jar.get("bb_programa")?.value) === "glp1";
  const intent = parseIntent(sp.plan ?? null, sp.pago ?? null) ?? decodeIntent(jar.get(INTENT_COOKIE)?.value);
  // Cada respuesta de la primera pregunta es también un enlace (funciona antes de que cargue el JavaScript), con los mismos
  // parámetros del anuncio para no perder la promesa ni la atribución.
  const keep = new URLSearchParams(Object.entries(sp).filter(([k, v]) => typeof v === "string" && k !== "objetivo" && k !== "paso" && k !== "edad") as [string, string][]);
  // 26 dic: la primera pantalla es la edad; su enlace vuelve aquí en la pregunta de la meta.
  const band = parseBand(sp.edad);
  const ages = new URLSearchParams(keep);
  if (initialGoal && sp.objetivo) ages.set("objetivo", initialGoal);
  ages.set("edad", "__EDAD__");
  ages.set("paso", "meta");
  const ageHref = `/empezar?${ages.toString()}`;
  if (band) keep.set("edad", String(band));
  keep.set("objetivo", "__GOAL__");
  keep.set("paso", "2");
  const goalHref = `/empezar?${keep.toString()}`;
  const prefs = await getPrefs();
  const t = tr(prefs.locale);
  // 0082: con el enlace de un socio (H2U) la línea del plan listo dice su regalo: hoy no se cobra nada.
  const socio = socioOf(jar.get(SOCIO_COOKIE)?.value ?? (sp.utm_source === "h2u" ? "h2u" : null));
  // 30 dic 2026: sin socio, los 7 días gratis de la web.
  const free = trialSocio(socio?.id);
  const priceLine = socio
    ? `${t("{n} días gratis, regalo de {socio}", { n: socio.trialDays, socio: socio.name })} · ${t("Hoy $0")}`
    : free
    ? t("Hoy pagas $0. {n} días gratis y cancelas cuando quieras.", { n: free.trialDays })
    : payNowNow()
    ? `${t("Hoy desde {price}", { price: money(promoPrice("entreno")) })} · ${t("Garantía de {n} días", { n: GUARANTEE_DAYS })}`
    : "";

  // #363: solo con números reales y suficientes (si no, no se muestra nada).
  const proof = isSupabaseConfigured ? proofCount(await weeklyWorkouts().catch(() => null)) : null;

  // 28 dic: "Guardar mi plan" pide el correo ahí mismo. Dentro de Instagram o Facebook se marca, como en /entrar.
  const saveHere = isSupabaseConfigured && registroSinClave() ? { inapp: inAppOpenIn(detectInstallEnv((await headers()).get("user-agent") ?? "")) !== null } : null;

  return (
    <>
      <FunnelTracker view="page_view" props={{ screen: "empezar" }} />
      <LocaleProvider locale={prefs.locale} units={prefs.units}>
        <Wizard anon saveHere={saveHere} locale={prefs.locale} units={null} name="" demo={false} initialGoal={initialGoal} glp1={glp1} country={null} intent={intent} trialEndsAt={null} priceLine={priceLine} freeDays={free?.trialDays ?? null} proof={proof} adPromise={adPromise(sp.utm_source, sp.utm_campaign)} ageHref={ageHref} initialBand={band} fromAgeLink={sp.paso === "meta" && band != null} goalHref={goalHref} fromGoalLink={sp.paso === "2"} />
      </LocaleProvider>
    </>
  );
}
