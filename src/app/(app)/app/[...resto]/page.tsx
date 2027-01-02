import { NoDisponible } from "@/components/no-disponible";

// Cualquier dirección de /app que no existe: se queda dentro de la app, con su menú, en vez de llevar a la portada web.
export default function Resto() {
  return <NoDisponible />;
}
