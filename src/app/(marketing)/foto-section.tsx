import Link from "next/link";
import { ArrowRight, Check } from "@/components/icons";
import { FotoEjemplo } from "@/components/foto-ejemplo";
import { Tp } from "@/components/tp";
import { promoPrice } from "@/lib/trial";
import { payNowNow } from "@/lib/card-required";
import { usd } from "@/lib/plans";
import { COMPLETO, SIGNUP } from "./content";

// 29 dic 2026: la foto de la comida, para tocar en la portada. El precio que se dice es el del plan que la trae.
const POINTS = [
  "Te preguntamos lo que no se ve: aceite, azúcar o salsa",
  "Reconoce comida latina, no solo ensaladas",
  "Corriges los gramos antes de guardar",
  "Suma a tu meta del día, junto con tu entreno",
];

export function FotoSection() {
  return (
    <section id="foto-comida" aria-labelledby="foto-comida-t" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-14 sm:px-6 sm:pt-24">
      <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <div>
          <h2 id="foto-comida-t" className="text-4xl font-extrabold tracking-[-0.03em] text-ink text-balance sm:text-5xl lg:text-6xl"><Tp>Una foto a tu plato y ves sus calorías.</Tp></h2>
          <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-muted text-pretty sm:text-xl">Sin buscar alimento por alimento. Prueba con este plato: cambia el aceite y mira el total.</p>
          <ul className="mt-6 hidden space-y-3 lg:block"><Points /></ul>
          <div className="mt-8 hidden lg:block"><Cta /></div>
        </div>
        <FotoEjemplo where="portada" />
        <div className="lg:hidden"><ul className="space-y-3"><Points /></ul><div className="mt-6"><Cta /></div></div>
      </div>
    </section>
  );
}

function Points() {
  return <>{POINTS.map((p) => <li key={p} className="flex items-start gap-3 font-semibold text-ink"><span aria-hidden className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-ink"><Check weight="bold" className="size-3.5 text-banana" /></span>{p}</li>)}</>;
}

function Cta() {
  return (
    <>
      <Link href={`${SIGNUP}?plan=${COMPLETO.id}&pago=mes`} data-cta="foto-comida" className="pressable inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink px-8 text-base font-extrabold text-banana shadow-lift hover:bg-black sm:w-auto">Crear mi plan con comida <ArrowRight weight="bold" aria-hidden className="size-5" /></Link>
      <p className="mt-3 text-sm text-muted text-pretty">Incluido en {COMPLETO.name}{payNowNow() ? `: ${usd(promoPrice(COMPLETO.id))} tu primer mes, luego ${usd(COMPLETO.price.mes)} al mes` : ""}. Es un cálculo aproximado.</p>
    </>
  );
}
