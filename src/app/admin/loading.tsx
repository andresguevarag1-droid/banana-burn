// Estado de carga compartido por todas las secciones del panel: aparece al instante al tocar una sección
// (con la misma forma que el contenido, para que la página no "salte" al llegar).
const sh = "rounded-[20px] bg-[linear-gradient(100deg,#F3ECDA_30%,#FBF7EC_50%,#F3ECDA_70%)] bg-[length:200%_100%] animate-[bb-shimmer_1.2s_linear_infinite] motion-reduce:animate-none";

export default function AdminLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Cargando la sección…</span>
      <div className="space-y-2" aria-hidden>
        <div className={`h-9 w-56 ${sh}`} />
        <div className={`h-4 w-full max-w-md ${sh}`} />
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, i) => <div key={i} className={`h-28 ${sh}`} />)}
      </div>
      <div className={`h-72 ${sh}`} aria-hidden />
    </div>
  );
}
