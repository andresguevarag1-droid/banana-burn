"use client";
import { useEffect, useMemo, useState } from "react";
import { BananaBunch, BrandIcon, Calendar, CaretDown, Clock, Egg } from "@/components/icons";
import { MEAL_END, flashPlan, fmtQty, ingText, localHour, portionOf, type Recipe, type Slot } from "@/lib/recipes";
import { SLOTS_MEAL, sumMeals, type MealItem } from "@/lib/meals-shared";
import { useLocale, useT } from "@/lib/i18n/client";
import { rich } from "@/lib/i18n/rich";
import type { Locale } from "@/lib/i18n/locale";
import type { T } from "@/lib/i18n/t";
import { AddRecipe } from "./add";

const SLOT_N: Record<Slot, string> = { desayuno: "Desayuno", almuerzo: "Almuerzo", merienda: "Merienda", cena: "Cena" };
const list = (xs: string[], t: T) => (xs.length > 1 ? t("{a} y {b}", { a: xs.slice(0, -1).join(", "), b: xs.at(-1)! }) : xs[0] ?? "");

function Bullets({ items }: { items: string[] }) {
  return <ul className="mt-1 space-y-1 text-sm text-body">{items.map((t, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-banana-ink" />{t}</li>)}</ul>;
}

/**
 * Tarjeta de receta. En el menú (`portions` definido) los ingredientes salen ya calculados para tu porción;
 * en la lista general, para la receta completa.
 */
export function RecipeCard({ r, portions, showSlot = false, dateKey, demo, base, open = false, noAdd = false }: { r: Recipe; portions?: number; showSlot?: boolean; dateKey: string; demo: boolean; base?: MealItem[]; open?: boolean; noAdd?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const mine = portions ?? 1;
  const m = portionOf(r, mine);
  const forMe = portions != null;
  return (
    <details className="card group overflow-hidden" open={open || undefined}>
      <summary className="cursor-pointer list-none p-4 flex items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className="grid place-items-center size-12 shrink-0 rounded-2xl bg-banana-soft text-banana-ink"><BrandIcon name={r.icon} className="size-7" /></span>
        <span className="flex-1 min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-muted">{showSlot && <span className="text-banana-ink">{t(SLOT_N[r.slot])}</span>}<span className="inline-flex items-center gap-1"><Clock weight="bold" className="size-3.5" />{r.min} min</span>{forMe && mine !== 1 && <span>{t(mine === 1 ? "{n} porción" : "{n} porciones", { n: fmtQty(mine, locale) })}</span>}</span>
          <span className="block font-extrabold text-ink leading-tight">{t(r.t)}</span>
          <span className="block text-xs text-muted tabular-nums">{t("{kcal} kcal, {p} g proteína, {c} g carbos, {f} g grasa", { kcal: m.kcal, p: m.p, c: m.c, f: m.f })}</span>
        </span>
        <CaretDown weight="bold" className="size-5 shrink-0 text-faint transition-transform duration-(--dur-fast) ease-out group-open:rotate-180" />
      </summary>
      <div className="px-4 pb-4 grid gap-4 sm:grid-cols-2">
        <div>
          {forMe ? (
            <>
              <p className="text-sm font-bold text-ink">{t("Ingredientes para tu porción")}</p>
              <Bullets items={r.ix.map((i) => ingText(i, mine, r.serves, t, locale))} />
              {r.serves > 1 && (
                <details className="mt-2 group/full">
                  <summary className="tap cursor-pointer list-none inline-flex items-center gap-1 text-xs font-bold text-muted hover:text-ink [&::-webkit-details-marker]:hidden">{t("Receta completa para cocinar de una vez (rinde {n})", { n: r.serves })}<CaretDown weight="bold" className="size-3.5 transition-transform duration-(--dur-fast) ease-out group-open/full:rotate-180" /></summary>
                  <Bullets items={r.ix.map((i) => ingText(i, r.serves, r.serves, t, locale))} />
                </details>
              )}
            </>
          ) : (
            <><p className="text-sm font-bold text-ink">{r.serves > 1 ? t("Ingredientes (rinde {n} porciones)", { n: r.serves }) : t("Ingredientes")}</p><Bullets items={r.ix.map((i) => ingText(i, r.serves, r.serves, t, locale))} /></>
          )}
        </div>
        <div><p className="text-sm font-bold text-ink">{t("Preparación")}</p><ol className="mt-1 space-y-1 text-sm text-body">{r.steps.map((s, i) => <li key={i}>{i + 1}. {t(s)}</li>)}</ol></div>
        <div className="sm:col-span-2 flex flex-wrap items-center gap-2">{r.tags.map((x) => <span key={x} className="chip bg-cream text-ink">{t(x)}</span>)}{!noAdd && <span className="ml-auto"><AddRecipe item={{ slot: r.slot, name: r.t, qty: mine, kcal: m.kcal, protein: m.p, carbs: m.c, fat: m.f }} dateKey={dateKey} demo={demo} base={base} /></span>}</div>
      </div>
    </details>
  );
}

const fmtDay = (iso: string, locale: Locale) => new Date(iso + "T12:00:00").toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });

/**
 * Menú flash según la hora del celular: lo que falta hoy solo para los tiempos que quedan
 * (sin desayuno pasadas las 11:00) y aparte lo de mañana con sus ingredientes para comprar o dejar listo.
 * Desde las 20:00 el menú principal es el de mañana completo.
 */
export function MenuToday({ target, eaten: eaten0, quick: quick0, dateKey, demo, hour: hour0 }: { target: { kcal: number; protein: number }; eaten: MealItem[]; quick: { kcal: number; protein: number }; dateKey: string; demo: boolean; hour: number }) {
  const t = useT();
  const locale = useLocale();
  const n0 = (n: number) => Math.round(n).toLocaleString(locale);
  const num = (s: string) => <b className="text-ink tabular-nums">{s}</b>;
  const slots = (xs: Slot[]) => list(xs.map((s) => t(SLOT_N[s]).toLowerCase()), t);
  const [eaten, setEaten] = useState(eaten0);
  const [quick, setQuick] = useState(quick0);
  const [hour, setHour] = useState(hour0);
  useEffect(() => {
    if (!demo) return;
    try {
      const s = localStorage.getItem(`bb.meals.${dateKey}`); if (s) setEaten(JSON.parse(s));
      const d = localStorage.getItem(`bb.daily.${dateKey}`); if (d) { const l = JSON.parse(d); setQuick({ kcal: Number(l.kcal) || 0, protein: Number(l.protein) || 0 }); }
    } catch { /* */ }
  }, [demo, dateKey]);
  // La hora del dispositivo manda (el servidor solo da la primera pintura con la zona del usuario).
  useEffect(() => {
    const tick = () => setHour(localHour(new Date()));
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  const sum = sumMeals(eaten);
  const left = { kcal: Math.round(target.kcal - sum.kcal - quick.kcal), protein: Math.round(target.protein - sum.protein - quick.protein) };
  const logged = SLOTS_MEAL.filter((s) => eaten.some((i) => i.slot === s.id)).map((s) => s.id);
  const plan = useMemo(() => flashPlan({ hour: Math.floor(hour * 4) / 4, todayIso: dateKey, logged, left, target }), [Math.floor(hour * 4), dateKey, logged.join(), left.kcal, left.protein, target.kcal, target.protein]); // eslint-disable-line react-hooks/exhaustive-deps
  const menu = plan.today.menu;
  const dp = menu.p - left.protein;
  const tomorrow = plan.tomorrow;

  const tomorrowBlock = (main: boolean) => tomorrow.menu.items.length ? (
    <div className={main ? "mt-4" : "mt-5 rounded-2xl bg-white/55 p-4"}>
      {!main && <h3 className="flex items-center gap-2 font-extrabold text-ink"><Calendar weight="duotone" className="size-5" />{t("Para mañana")}</h3>}
      {!main && <p className="text-sm text-ink/75">{t("{meals} del {day}. Revisa los ingredientes para comprar o dejar listo.", { meals: slots(tomorrow.slots).replace(/^./, (c) => c.toUpperCase()), day: fmtDay(tomorrow.iso, locale) })}</p>}
      <div className="mt-3 space-y-2">{tomorrow.menu.items.map((x) => <RecipeCard key={x.r.id} r={x.r} portions={x.portions} showSlot dateKey={dateKey} demo={demo} base={eaten0} open={x.r.slot === "desayuno"} noAdd />)}</div>
    </div>
  ) : null;

  if (plan.mode === "manana") {
    const cenaOpen = !logged.includes("cena") && hour < MEAL_END.cena && left.kcal >= 150;
    return (
      <section className="rounded-[1.75rem] bg-banana p-5" aria-labelledby="menu-h">
        <h2 id="menu-h" className="flex items-center gap-2 text-xl font-extrabold text-ink"><BananaBunch className="size-6 text-ink" />{t("Tu menú de mañana")}</h2>
        <p className="mt-1 text-sm text-ink/75 first-letter:uppercase">{rich(t("{day}: {kcal} y {protein}. Revisa los ingredientes para comprar o dejar listo."), { day: fmtDay(tomorrow.iso, locale), kcal: num(`${n0(tomorrow.menu.kcal)} kcal`), protein: num(t("{n} g de proteína", { n: n0(tomorrow.menu.p) })) })}</p>
        {cenaOpen && <p className="mt-1 text-sm text-ink/75">{t("Hoy te faltan {kcal} kcal. Si todavía cenas, que sea algo ligero y con proteína.", { kcal: n0(left.kcal) })}</p>}
        {tomorrowBlock(true)}
      </section>
    );
  }

  return (
    <section className="rounded-[1.75rem] bg-banana p-5" aria-labelledby="menu-h">
      <h2 id="menu-h" className="flex items-center gap-2 text-xl font-extrabold text-ink"><BananaBunch className="size-6 text-ink" />{t("Tu menú para lo que falta hoy")}</h2>
      {left.kcal < 150 ? (
        <div className="mt-2 text-ink">
          <p className="text-lg font-bold">{left.kcal < 0 ? t("Hoy ya pasaste tu meta por {kcal} kcal.", { kcal: n0(-left.kcal) }) : t("Ya cubriste tus calorías de hoy.")}</p>
          {left.protein > 10
            ? <p className="mt-1 flex items-start gap-2 text-sm text-ink/75"><Egg weight="duotone" className="size-5 shrink-0" />{t("Te faltan {g} g de proteína: yogur griego 0 % (20 g por 200 g) o claras de huevo son proteína casi sin calorías.", { g: n0(left.protein) })}</p>
            : <p className="mt-1 text-sm text-ink/75">{t("Mañana el menú se arma de nuevo con tu meta completa.")}</p>}
        </div>
      ) : !plan.today.slots.length ? (
        <p className="mt-2 text-sm text-ink/75">{rich(t("Te faltan {kcal}, pero ya no quedan comidas por sugerir hoy. Si te da hambre, elige algo ligero con proteína."), { kcal: num(`${n0(left.kcal)} kcal`) })}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-ink/75">{rich(t(logged.length ? "Te faltan {kcal} y {protein} para {meals} (ya registraste {done})." : "Te faltan {kcal} y {protein} para {meals}."), { kcal: num(`${n0(left.kcal)} kcal`), protein: num(t("{n} g de proteína", { n: n0(Math.max(0, left.protein)) })), meals: slots(plan.today.slots), done: slots(logged) })}</p>
          <p className="mt-2 text-lg font-bold text-ink tabular-nums">{t("Este menú: {kcal} kcal y {g} g de proteína", { kcal: n0(menu.kcal), g: n0(menu.p) })}</p>
          {left.protein > 0 && dp > 10 && <p className="text-sm text-ink/75">{t("Trae {g} g de proteína de más: está bien, la proteína extra da saciedad y protege tu músculo mientras bajas de peso.", { g: n0(dp) })}</p>}
          {left.protein > 0 && dp < -10 && <p className="text-sm text-ink/75">{t("Te quedarían {g} g de proteína por cubrir: súmale un yogur griego 0 % (20 g) o un scoop de whey (24 g).", { g: n0(-dp) })}</p>}
          {!plan.today.slots.includes("merienda") && menu.items.some((x) => x.r.slot === "merienda") && <p className="text-sm text-ink/75">{t("Te falta bastante para una sola comida, así que sumamos una merienda extra.")}</p>}
          <div className="mt-4 space-y-2">{menu.items.map((x) => <RecipeCard key={x.r.id} r={x.r} portions={x.portions} showSlot dateKey={dateKey} demo={demo} base={eaten0} />)}</div>
        </>
      )}
      {tomorrowBlock(false)}
    </section>
  );
}
