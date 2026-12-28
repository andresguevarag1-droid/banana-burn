"use client";
// Primera pantalla de /empezar (28 dic 2026): lo que la app hace, a la vista antes de pedir nada. 17 de 19 visitas de anuncio se
// fueron sin tocar: la pantalla preguntaba la edad sin enseñar el entreno. Va marcado como ejemplo: todavía no es su plan.
import { ExerciseMotion } from "@/components/exercise-motion";
import type { T } from "@/lib/i18n/t";

export function ExerciseExample({ t }: { t: T }) {
  const chip = "rounded-full bg-cream px-2.5 py-1 tabular-nums";
  return (
    <div data-ejemplo className="flex items-center gap-3 rounded-2xl border border-line bg-white p-3">
      <span aria-hidden className="relative block size-24 shrink-0 overflow-hidden rounded-xl bg-banana"><ExerciseMotion anim="goblet" label={false} priority className="absolute inset-1" /></span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-muted">{t("Así te guía, por ejemplo:")}</p>
        <p className="font-extrabold text-ink">{t("Sentadilla goblet")}</p>
        <ul className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-bold text-ink">
          <li className={chip}>{t("3 series")}</li><li className={chip}>{t("10 a 12 repeticiones")}</li><li className={chip}>{t("12 kg")}</li>
        </ul>
      </div>
    </div>
  );
}
