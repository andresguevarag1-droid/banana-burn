"use client";
// 1 ene 2027: los campos de la tarjeta van en su propia caja, con candado, marcas y "hoy no se cobra nada" pegados a ellos.
// Antes todo eso estaba en "Pago seguro", al final de la pantalla.
import { Check, Lock } from "@/components/icons";
import { useT } from "@/lib/i18n/client";

export function CardBox({ on, children }: { on?: boolean; children: React.ReactNode }) {
  const t = useT();
  if (!on) return <>{children}</>;
  return (
    <div data-card-box role="group" aria-label={t("Pago seguro")} className="rounded-[1.5rem] border-2 border-ink/15 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-peel text-white"><Lock weight="bold" className="size-4.5" /></span>
          <p className="text-sm font-extrabold leading-tight text-ink">{t("Pago seguro")}<span className="block text-xs font-semibold text-peel">{t("Hoy no se cobra nada.")}</span></p>
        </div>
        <ul aria-label={t("Visa y Mastercard")} className="flex gap-1.5">
          {["Visa", "Mastercard"].map((b) => (
            <li key={b} className="grid h-7 w-10 place-items-center rounded-md border border-line bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/pagos/${b.toLowerCase()}.svg`} alt={b} width={24} height={24} className="size-6" />
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-3">{children}</div>
      <p className="mt-3 flex items-start gap-2 text-xs font-semibold text-body text-pretty"><Check weight="bold" aria-hidden className="mt-0.5 size-3.5 shrink-0 text-peel" />{t("Banana Burn no ve ni guarda el número de tu tarjeta")}</p>
    </div>
  );
}

/** Los 2 toques de Mi plan, con los mismos nombres de sus botones (card-panel.tsx; lo vigila tarjeta-confianza.test.tsx). Es un dibujo: no se toca. */
export function AsiSeCancela() {
  const t = useT();
  const steps = [[t("En Mi plan tocas"), t("Cancelar mi plan"), "border border-line bg-white text-bad"], [t("Y confirmas"), t("Confirmar cancelación"), "bg-bad text-white"]];
  return (
    <section data-asi-se-cancela aria-labelledby="asi-se-cancela" className="rounded-2xl border border-line bg-white p-4">
      <h2 id="asi-se-cancela" className="font-extrabold text-ink">{t("Así se cancela, en 2 toques")}</h2>
      <ol className="mt-2.5 grid grid-cols-2 gap-2.5">
        {steps.map(([when, label, cls], i) => (
          <li key={label} className="flex flex-col rounded-2xl bg-cream p-3">
            <span className="text-xs font-semibold text-muted">{i + 1}. {when}</span>
            <span className={`mt-2 grid min-h-10 flex-1 place-items-center rounded-full px-2 py-1.5 text-center text-xs font-bold leading-tight ${cls}`}>{label}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2.5 text-xs font-semibold text-body text-pretty">{t("Sin llamadas ni correos. Si lo haces antes del primer cobro, no pagas nada.")}</p>
    </section>
  );
}
