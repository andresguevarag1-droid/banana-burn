import { LegalPage, type LegalSection } from "../legal";
import { social } from "../seo";

// Pública e igual para todos: ISR (la CDN la sirve y se regenera cada hora; nada depende de la persona).
export const revalidate = 3600;

// Dirección de soporte de la ficha del App Store: Apple pide que lleve a datos de contacto reales, sin iniciar sesión.
const DESCRIPTION = "Cómo contactar a Banana Burn y respuestas rápidas sobre tu cuenta, tu plan, tus datos y los permisos de la app.";
export const metadata = { title: "Ayuda y contacto", description: DESCRIPTION, ...social({ title: "Ayuda de Banana Burn", description: DESCRIPTION, path: "/ayuda" }) };

const S: LegalSection[] = [
  { id: "contacto", t: "Escríbenos", p: [
    "Correo: hola@bananaburn.app. Escríbenos desde el correo de tu cuenta y cuéntanos qué pasó y en qué pantalla.",
    "Dentro de la app también puedes abrir un caso en Soporte y adjuntar una foto de la pantalla.",
    "Correo postal: Atlas Solutions CR LLC, 9251 SW 13th St, Miami, FL 33174, Estados Unidos.",
  ] },
  { id: "entrar", t: "No puedo entrar a mi cuenta", p: [
    "Entra con el mismo correo o el mismo botón que usaste la primera vez. Si entras con Apple y ocultaste tu correo, usa \"Ya tengo un plan en otra cuenta\" para volver a la cuenta donde está tu plan.",
  ] },
  { id: "plan", t: "Cambiar o cancelar mi plan", p: [
    [
      "Si lo compraste en la app de iPhone: abre Ajustes, toca tu nombre, luego Suscripciones y Banana Burn. Los reembolsos de esas compras los decide Apple, en reportaproblem.apple.com.",
      "Si lo compraste en la app de Android: abre Google Play, toca tu foto, luego Pagos y suscripciones, Suscripciones y Banana Burn. Ahí también se piden los reembolsos.",
      "Si lo compraste en la web: entra a tu cuenta en www.bananaburn.app y ve a Mi plan.",
    ],
    "Borrar la app no cancela el plan.",
  ] },
  { id: "datos", t: "Descargar mis datos o borrar mi cuenta", p: [
    "Las dos opciones están al final de Perfil: Descargar mis datos y Borrar mi cuenta. Si compraste tu plan en la app de iPhone o de Android, cancélalo primero en esa tienda.",
  ] },
  { id: "permisos", t: "Permisos del teléfono", p: [
    "La cámara, las fotos, la ubicación, Salud y los avisos son opcionales. Puedes cambiarlos en los ajustes de tu teléfono, en Banana Burn. Sin ellos, el resto de la app funciona igual.",
  ] },
  { id: "comunidad", t: "Reportar o bloquear a alguien", p: [
    "En la comunidad, toca la bandera de una publicación, los tres puntos de un comentario o las opciones de un perfil. Ahí puedes reportar o bloquear.",
  ] },
  { id: "salud", t: "Antes de entrenar", p: [
    "Banana Burn no da consejo médico. Si tienes una lesión, una condición de salud o estás embarazada, consulta a tu médico antes de empezar.",
  ] },
  { id: "english", t: "Help in English", p: [
    "Write to hola@bananaburn.app in English and we will answer in English.",
  ] },
];

export default function Page() {
  return <LegalPage title="Ayuda y contacto" updated="1 de enero de 2027" intro="Aquí están las formas de hablar con nosotros y las respuestas a lo que más se necesita." sections={S} />;
}
