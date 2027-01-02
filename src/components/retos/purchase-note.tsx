import { ES } from "@/lib/i18n/es";
import type { T } from "@/lib/i18n/t";
import { rich } from "@/lib/i18n/rich";
import { PREMIUM_RETOS_NOTE } from "@/lib/plans";

/** Aclara el acceso antes de pagar sin cambiar las reglas del servidor. */
export function PurchaseNote({ nutrition = false, t = ES }: { nutrition?: boolean; t?: T }) {
  return <div className="mt-3 space-y-1 text-xs text-muted">
    <p>{t(PREMIUM_RETOS_NOTE)}</p>
    <p>{t("Tu plan incluye entrenos, progreso y retos gratis. Necesitas un plan activo para usar tu compra.")}</p>
    {nutrition && <p>{rich(t("Los ajustes y el registro de comida requieren Entreno + Nutrición. {not}."), { not: <s>{t("Nutrición incluida con esta compra")}</s> })}</p>}
    <p>{t("Precio con IVA incluido. Sin renovación de este pago.")}</p>
  </div>;
}
