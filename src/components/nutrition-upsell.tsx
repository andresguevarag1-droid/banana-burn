"use client";
import Link from "next/link";
import { FunnelTracker } from "@/components/analytics";
import { FotoEjemplo } from "@/components/foto-ejemplo";
import { Egg } from "@/components/icons";
import { NUTRITION_PLAN_NAME, type NutritionUpsellGoal } from "@/lib/plan-access";
import { PLANS } from "@/lib/plans";
import { usd2 } from "@/lib/num";
import { useT } from "@/lib/i18n/client";

/** Misma propuesta en Comida y en el cierre; el cobro sigue en Mi plan. */
export function NutritionUpsell({ goal, compact = false }: { goal: NutritionUpsellGoal; compact?: boolean }) {
  const t = useT();
  const plan = PLANS.find((p) => p.id === "completo")!;
  const protein = goal === "protein";
  const Heading = compact ? "h2" : "h1";
  return (
    <section className="card p-4 sm:p-6 text-left">
      <FunnelTracker view="page_view" props={{ screen: "nutrition_upsell", placement: compact ? "workout" : "nutrition" }} />
      <span aria-hidden className="grid size-12 place-items-center rounded-2xl bg-banana-soft text-ink"><Egg className="size-7" /></span>
      <p className="eyebrow mt-4">{t(NUTRITION_PLAN_NAME)}</p>
      <Heading className={`${compact ? "text-xl" : "text-3xl"} mt-2 font-extrabold tracking-tight text-ink text-balance`}>{t(compact ? "Comer para tu objetivo" : protein ? "Proteína primero para cuidar tu músculo" : "Alimenta la fuerza que estás construyendo")}</Heading>
      <p className="mt-3 text-body">{t(protein ? "Al bajar de peso, dale prioridad a la proteína. Con este plan ves tu meta diaria y registras lo que comes para acompañar tu entreno." : "Acompaña tu entreno con calorías y macros calculados para ti, y revisa cuánto llevas durante el día.")}</p>
      {!compact && <div className="mt-5"><p className="mb-3 text-lg font-extrabold text-ink">{t("Tómale una foto a tu plato y mira sus calorías")}</p><FotoEjemplo t={t} where="mejorar" /></div>}
      {!compact && <ul className="mt-4 space-y-2 text-body"><li>{t("Foto de tu comida: hasta 5 al día.")}</li><li>{t("Tu meta de proteína y calorías según tu objetivo.")}</li><li>{t("Registro de comidas y recetas latinas.")}</li><li>{t("Menú con lo que te falta hoy y ajuste semanal según tu peso.")}</li></ul>}
      {protein && <p className="mt-3 text-sm text-muted">{t("Si usas GLP-1, incluye Banana Shield. No sustituye la indicación de tu médico.")}</p>}
      <p className="mt-4 font-bold text-ink tabular-nums">{t("{m}/mes o {y}/año", { m: usd2(plan.price.mes), y: usd2(plan.price.anual) })}</p>
      <p className="mt-1 text-xs text-muted">{t("Precios en USD, IVA incluido. El anual se paga completo. Revisa las condiciones del cambio en Mi plan.")}</p>
      <Link href="/app/suscripcion" data-cta={compact ? "entreno-nutricion-mejorar" : "nutricion-mejorar"} className={`${compact ? "btn-ghost" : "btn-primary"} mt-4 w-full`}>{t("Ver cambio de plan")}</Link>
    </section>
  );
}
