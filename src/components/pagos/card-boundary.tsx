"use client";
// Si el formulario de la tarjeta falla, falla solo él (27 dic 2026). El 26 dic a una persona se le cayó la pantalla de pago
// completa 12 s después de cargar el formulario: vio "Algo salió mal" y se fue. Ahora el resto de la pantalla sigue (plan,
// precio, garantía), el formulario se vuelve a montar solo una vez y, si falla de nuevo, ofrece un botón para reintentar.
import { Component, type ReactNode } from "react";
import { reportBoundaryError } from "@/lib/monitor/client";
import { useT } from "@/lib/i18n/client";

/** Aviso con botón para volver a cargar el formulario (falla de Stripe, sin conexión o espera larga). */
export function CardRetry({ onRetry, paying = false }: { onRetry: () => void; paying?: boolean }) {
  const t = useT();
  return (
    <div role="alert" data-card-retry className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">
      <p className="text-pretty">{paying ? t("El formulario falló después de que tocaste pagar. Revisa tu correo: si te llegó el recibo, tu pago ya entró. Si no, vuelve a cargar.") : t("No pudimos cargar el formulario de la tarjeta. No se hizo ningún cobro.")}</p>
      <button type="button" onClick={onRetry} className="btn-primary mt-3 h-12 w-full">{t("Volver a cargar")}</button>
    </div>
  );
}

/** `paying`: ya tocó pagar. Ahí no se sabe si el cobro entró: no se vuelve a montar solo (evita pagar dos veces) y el aviso lo dice. */
type Props = { children: ReactNode; onFail?: () => void; paying?: () => boolean };
export class CardBoundary extends Component<Props, { failed: boolean; tries: number }> {
  state = { failed: false, tries: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    reportBoundaryError(error);
    this.props.onFail?.();
    if (this.state.tries === 0 && !this.props.paying?.()) this.retry();
  }
  retry = () => this.setState((s) => ({ failed: false, tries: s.tries + 1 }));
  render() {
    if (this.state.failed) {
      const paying = this.props.paying?.() ?? false;
      return this.state.tries === 0 && !paying ? null : <CardRetry onRetry={this.retry} paying={paying} />;
    }
    return <div key={this.state.tries}>{this.props.children}</div>;
  }
}
