// Cada sección entra con un fundido corto (160 ms, solo opacidad y 4 px): se nota el cambio sin frenar a quien navega
// el panel decenas de veces al día. Con "reducir movimiento" solo cambia la opacidad.
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-[bb-page_160ms_cubic-bezier(.23,1,.32,1)_both] motion-reduce:animate-[bb-fade_160ms_ease-out_both]">{children}</div>;
}
